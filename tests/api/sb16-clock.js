#!/usr/bin/env node
import assert from "node:assert/strict";
import { v86 } from "../../src/main.js";
import { SB16 } from "../../src/sb16.js";
import { save_state, restore_state } from "../../src/state.js";

// A real SB16 with a synchronous RAM-backed DMA bus and an observable IRQ line.
function make(stereo, bits)
{
    const packets = [], events = [], rates = [], listeners = new Map();
    let read = 0, irqs = 0;
    const bus = {
        register(name, fn, self) { listeners.set(name, () => fn.call(self)); },
        send(name, data) { events.push(name); if(name === "dac-tell-sampling-rate") rates.push(data); if(name === "dac-send-data") packets.push(data); },
    };
    const dma = {
        channel_mask: new Uint8Array(8), on_unmask() {},
        do_write(buffer, offset, size, channel, done)
        {
            const bytes = Uint8Array.from({ length: size }, (_, i) => (read + i) & 255);
            read += size; buffer.set(offset, bytes, () => done(false));
        },
    };
    const io = { register_read() {}, register_write() {}, register_read_consecutive() {}, register_write_consecutive() {} };
    const sb = new SB16({ io, devices: { dma }, device_raise_irq() { irqs++; }, device_lower_irq() {} }, bus);
    Object.assign(sb, { dsp_stereo: stereo, dsp_16bit: bits === 16, dsp_signed: false,
        bytes_per_sample: bits / 8, sampling_rate: 20000, dma_channel: 1,
        dma_bytes_count: 400 * (stereo ? 2 : 1) * bits / 8,
        dma_bytes_left: 400 * (stereo ? 2 : 1) * bits / 8,
        dma_bytes_block: 100 * (stereo ? 2 : 1) * bits / 8, pcm_active: true, pcm_clock: 0 });
    return { sb, packets, events, rates, request: listeners.get("dac-request-data"), read: () => read, irqs: () => irqs };
}
for(const stereo of [false, true]) for(const bits of [8, 16])
{
    const t = make(stereo, bits), bytes = (stereo ? 2 : 1) * bits / 8;
    for(let i = 0; i < 10; i++) t.request();
    assert.equal(t.read(), 0, "Host requests advanced guest DMA");
    t.sb.timer(4); assert.equal(t.read(), 0);
    t.sb.timer(5); assert.equal(t.read(), 100 * bytes);
    t.sb.timer(10); t.sb.timer(15);
    assert.equal(t.irqs(), 0);
    t.sb.timer(20); assert.equal(t.irqs(), 1);
    assert.equal(t.read(), 400 * bytes);
    t.request();
    const left = t.packets.flatMap(p => Array.from(p[0]));
    const right = t.packets.flatMap(p => Array.from(p[1]));
    assert.equal(left.length, 400); assert.equal(right.length, 400);
    function expected(frame, channel)
    {
        const sample = frame * (stereo ? 2 : 1) + (stereo ? channel : 0);
        const at = sample * bits / 8;
        const value = bits === 8 ? at & 255 : (at & 255) | ((at + 1 & 255) << 8);
        return Math.fround(value / (bits === 8 ? 127.5 : 32767.5) - 1);
    }
    for(let i = 0; i < 400; i++)
    {
        assert.equal(left[i], expected(i, 0)); assert.equal(right[i], expected(i, 1));
    }
}
const block = make(true, 16);
Object.assign(block.sb, { dma_bytes_block: 2048, dma_bytes_count: 4096, dma_bytes_left: 4096 });
block.sb.timer(25.599); assert.equal(block.read(), 0);
block.sb.timer(25.6); assert.equal(block.read(), 2048); assert.equal(block.irqs(), 0);
block.sb.timer(51.2); assert.equal(block.read(), 4096); assert.equal(block.irqs(), 1);
const frequent = make(true, 16);
Object.assign(frequent.sb, { dma_bytes_block: 2048, dma_bytes_count: 4096, dma_bytes_left: 4096 });
for(let i = 0; i <= 5120; i++) frequent.sb.timer(i / 100);
assert.equal(frequent.read(), block.read()); assert.equal(frequent.irqs(), block.irqs());
const delayed = make(true, 16);
delayed.sb.timer(20);
while(delayed.sb.timer(20) === 0) { /* allow pending clock quanta */ }
assert.equal(delayed.read(), 1600); assert.equal(delayed.irqs(), 1);
const paused = make(true, 16);
paused.sb.dma_paused = true; paused.sb.timer(5);
assert.equal(paused.read(), 0); const clock = v86.microtick;
v86.microtick = () => 5;
try { paused.sb.command = 0xD4; paused.sb.command_do(); }
finally { v86.microtick = clock; }
paused.sb.timer(10); assert.equal(paused.read(), 400);
const state = paused.sb.get_state();
paused.sb.set_state(state); paused.sb.timer(100000);
assert.equal(paused.read(), 400, "Restore caught up time spent outside the VM");
paused.sb.set_state(state.slice(0, 36));
assert.equal(paused.sb.pcm_active, true); assert.equal(paused.sb.pcm_credit, 0);
paused.sb.pcm_clock = -1; paused.sb.timer(200000);
assert.equal(paused.read(), 400, "VM resume caught up paused wall time");
const pending = make(true, 16);
pending.sb.timer(5); pending.sb.pcm_credit = .375;
const saved = pending.sb.get_state();
assert.equal(pending.sb.dac_buffers[0].length, 100, "Saving consumed pending PCM");
const encoded = save_state(pending.sb);
pending.sb.dac_buffers[0].clear(); pending.sb.dac_buffers[1].clear();
restore_state(pending.sb, encoded); pending.request();
assert.equal(pending.sb.pcm_credit, .375);
assert.deepEqual(pending.packets.at(-1), [saved[38], saved[39]]);
const direct = make(false, 8);
direct.sb.sampling_rate = 48000; direct.sb.dsp_reset();
assert.equal(direct.rates.at(-1), 22050);
direct.sb.command = 0x10; direct.sb.write_buffer.push(128);
direct.sb.command_do(); direct.sb.timer(1);
assert.equal(direct.read(), 0);
assert.equal(direct.packets.at(-1)[0].length, 1);
assert.ok(direct.events.includes("dac-drain"));
console.log("SB16 clock, PCM, IRQ, host independence and restore passed");
