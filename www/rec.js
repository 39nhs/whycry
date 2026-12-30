/* 마이크 소리를 1024개씩 모아 넘긴다. 128개마다 보내면 화면 쪽이 바빠진다. */
class Rec extends AudioWorkletProcessor {
  constructor() { super(); this.b = new Float32Array(1024); this.n = 0; }
  process(inputs) { const c = inputs[0][0]; if (c) for (const v of c) { this.b[this.n++] = v; if (this.n === 1024) { this.port.postMessage(this.b.slice(0)); this.n = 0; } } return true; }
}
registerProcessor('rec', Rec);
