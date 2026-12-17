#!/usr/bin/env node
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

// Execute the actual worklet function serialized by SpeakerWorkletDAC.
const source = fs.readFileSync(new URL("../../src/browser/speaker.js", import.meta.url), "utf8");
const start = source.indexOf("    function worklet()"), end = source.indexOf("\n    var worklet_string", start);
let Processor;
class AudioWorkletProcessor { constructor() { this.port = {}; } }
const context = vm.createContext({ AudioWorkletProcessor, Float32Array, sampleRate: 48000, currentTime: 0,
    registerProcessor(name, ctor) { Processor = ctor; } });
vm.runInContext(source.slice(start, end) + "\nworklet();", context);
const process = p => { const out = [new Float32Array(128), new Float32Array(128)]; p.process([], [out]); context.currentTime += 128 / 48000; return out; };
function queue(p, count, rate = 48000, value = 0.25)
{
    p.queue_push([new Float32Array(count).fill(value), new Float32Array(count).fill(-value)], rate);
}
const p = new Processor(); queue(p, 9600);
assert.equal(process(p)[0][50], .25);
for(let i = 0; i < 60; i++) process(p);
// A 160ms delivery stall consumes reserve; it must not insert any silence.
queue(p, 7680);
for(let i = 0; i < 60; i++) assert.equal(process(p)[0][50], .25);
// Exhaust the queue, then deliver data: recover in the next quantum, no fixed zero block.
for(let i = 0; i < 100; i++) process(p);
const before = p.read_index; process(p); assert.equal(p.read_index, before);
queue(p, 512); assert.equal(process(p)[0][50], .25);
p.reset(); queue(p, 10); p.draining = true;
const tail = process(p)[0]; assert.equal(tail[0], .25); assert.equal(p.stream_ended, true);
assert.equal(tail[100], 0);
p.reset(); queue(p, 9600, 48000); queue(p, 2400, 24000, .5);
for(let i = 0; i < 75; i++) process(p);
assert.equal(process(p)[0][50], .5, "Pending PCM changed rate or boundary inserted a gap");
p.reset(); queue(p, 100000);
assert.ok(p.queued_time() <= .201 && p.write_index - p.read_index < 65536);
for(let i = 0; i < 100; i++) queue(p, 1000, i & 1 ? 22050 : 44100);
assert.ok(p.queued_time() <= .501);
p.reset(); queue(p, 48); assert.equal(process(p)[0][20], 0);
context.currentTime += .21; assert.equal(process(p)[0][20], .25);
console.log("Worklet reserve, underflow recovery, short sounds, rate transitions and bounds passed");
