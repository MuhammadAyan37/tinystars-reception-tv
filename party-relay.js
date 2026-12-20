/* =====================================================================
   The message relay between the phone remote (control.html) and the TV
   (party.html): a very small MQTT client over a secure WebSocket, just
   publish and subscribe. It keeps a line open to every broker in the
   list (PARTY.remote.brokers, free public brokers), sends on all of
   them and listens on all of them, so one broker being down does not
   matter; whoever listens drops the second copy of a message.

   Nothing private travels here: commands are signed by the phone and
   checked by the TV (see party-config.js), and anything else is ignored.
   ===================================================================== */
function partyRelay(urls, topics, onMessage, onState) {
  "use strict";
  const enc = new TextEncoder(), dec = new TextDecoder();
  const str = t => { const b = enc.encode(t); return [b.length >> 8, b.length & 255, ...b]; };
  const varint = n => { const out = []; do { let d = n % 128; n = Math.floor(n / 128); if (n > 0) d |= 128; out.push(d); } while (n > 0); return out; };
  const packet = (first, body) => new Uint8Array([first, ...varint(body.length), ...body]);
  const lines = urls.map(url => ({ url, ws: null, up: false, buf: new Uint8Array(0), wait: 1500, ping: 0, heard: 0 }));
  const count = () => lines.filter(l => l.up).length;
  const tell = () => { try { if (onState) onState(count()); } catch (e) {} };

  function open(l) {
    let ws;
    try { ws = new WebSocket(l.url, "mqtt"); } catch (e) { return again(l); }
    l.ws = ws; ws.binaryType = "arraybuffer"; l.buf = new Uint8Array(0);
    // CONNECT: MQTT 3.1.1, a clean session, keep-alive 60 s, a client id of our own
    ws.onopen = () => { try { ws.send(packet(0x10, [...str("MQTT"), 4, 2, 0, 60, ...str("tsparty" + Math.random().toString(36).slice(2, 12))])); } catch (e) {} };
    ws.onmessage = e => {
      if (l.ws !== ws) return;
      const add = new Uint8Array(e.data), b = new Uint8Array(l.buf.length + add.length); b.set(l.buf); b.set(add, l.buf.length);
      l.buf = b; l.heard = Date.now(); read(l);
    };
    ws.onclose = () => { if (l.ws !== ws) return; l.ws = null; const was = l.up; l.up = false; clearInterval(l.ping); if (was) tell(); again(l); };
    ws.onerror = () => { try { ws.close(); } catch (e) {} };
  }
  function again(l) { setTimeout(() => open(l), l.wait); l.wait = Math.min(Math.round(l.wait * 1.6), 12000); }

  // take whole packets off the front of what has arrived (one WebSocket message can hold part of a packet, or several)
  function read(l) {
    for (;;) {
      const b = l.buf; if (b.length < 2) return;
      let i = 1, mul = 1, len = 0, d;
      do { if (i >= b.length) return; d = b[i++]; len += (d & 127) * mul; mul *= 128; } while (d & 128);
      if (b.length < i + len) return;
      const first = b[0], body = b.slice(i, i + len); l.buf = b.slice(i + len);
      const type = first >> 4;
      if (type === 2) {                                   // CONNACK: connected, so subscribe and start the keep-alive
        if (body[1] !== 0) { try { l.ws.close(); } catch (e) {} return; }
        l.up = true; l.wait = 1500;
        topics.forEach((t, k) => l.ws.send(packet(0x82, [0, k + 1, ...str(t), 0])));
        clearInterval(l.ping);
        l.ping = setInterval(() => {
          if (!l.ws) return;
          try { if (Date.now() - l.heard > 70000) l.ws.close(); else l.ws.send(new Uint8Array([0xC0, 0])); } catch (e) {}
        }, 25000);
        tell();
      } else if (type === 3) {                            // PUBLISH: a message on one of our topics
        const tl = (body[0] << 8) | body[1], qos = (first >> 1) & 3;
        try { onMessage(dec.decode(body.subarray(2, 2 + tl)), dec.decode(body.subarray(2 + tl + (qos ? 2 : 0)))); } catch (e) {}
      }
    }
  }

  lines.forEach(open);
  return {
    // send a text on a topic through every broker that is connected; returns how many took it
    publish(topic, text) {
      const p = packet(0x30, [...str(topic), ...enc.encode(text)]); let n = 0;
      lines.forEach(l => { if (l.up && l.ws && l.ws.readyState === 1) { try { l.ws.send(p); n++; } catch (e) {} } });
      return n;
    },
    up: count
  };
}
