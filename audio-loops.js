(function () {
  function activeRange(buffer, belowDb) {
    if (!Number.isFinite(belowDb)) return [0, buffer.length];
    const windowSamples = Math.max(1, Math.round(buffer.sampleRate * 0.1));
    const windowEnergy = new Float64Array(Math.ceil(buffer.length / windowSamples));
    let totalEnergy = 0;
    for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
      const samples = buffer.getChannelData(channel);
      for (let index = 0; index < samples.length; index++) {
        const energy = samples[index] * samples[index];
        windowEnergy[Math.floor(index / windowSamples)] += energy;
        totalEnergy += energy;
      }
    }
    if (!totalEnergy) return [0, buffer.length];
    const threshold = totalEnergy / buffer.length * Math.pow(10, belowDb / 10);
    const active = Array.from(windowEnergy, (energy, index) => energy / Math.min(windowSamples, buffer.length - index * windowSamples) >= threshold);
    let first = -1, last = -1, consecutive = 0;
    for (let index = 0; index < active.length; index++) {
      consecutive = active[index] ? consecutive + 1 : 0;
      if (consecutive >= 3) {
        if (first < 0) first = index - 2;
        last = index;
      }
    }
    if (first < 0) return [0, buffer.length];
    return [Math.max(0, (first - 1) * windowSamples), Math.min(buffer.length, (last + 2) * windowSamples)];
  }

  function prepare(context, buffer, options = {}) {
    const seconds = options.crossfadeSeconds ?? 0.12;
    if (!Number.isFinite(seconds) || seconds < 0) throw new RangeError('Invalid audio loop crossfade');
    if (options.trimBelowDb !== undefined && (!Number.isFinite(options.trimBelowDb) || options.trimBelowDb >= 0)) throw new RangeError('Invalid audio loop threshold');
    const [start, end] = activeRange(buffer, options.trimBelowDb);
    const length = end - start;
    const overlap = Math.min(Math.round(seconds * buffer.sampleRate), Math.floor(length / 4));
    if (overlap < 2) return { buffer, loopStart: 0, loopEnd: buffer.duration };
    const result = context.createBuffer(buffer.numberOfChannels, length, buffer.sampleRate);
    let headEnergy = 0, tailEnergy = 0, sharedEnergy = 0;
    for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
      const samples = buffer.getChannelData(channel);
      for (let index = 0; index < overlap; index++) {
        const head = samples[start + index], tail = samples[end - overlap + index];
        headEnergy += head * head;
        tailEnergy += tail * tail;
        sharedEnergy += head * tail;
      }
    }
    const correlation = Math.max(0, Math.min(1, sharedEnergy / Math.max(Math.sqrt(headEnergy * tailEnergy), 1e-30)));
    const headGains = new Float32Array(overlap), tailGains = new Float32Array(overlap);
    for (let index = 0; index < overlap; index++) {
      const angle = index / (overlap - 1) * Math.PI / 2;
      const head = Math.sin(angle), tail = Math.cos(angle);
      const normalization = Math.sqrt(1 + 2 * correlation * head * tail);
      headGains[index] = index === 0 ? 0 : head / normalization;
      tailGains[index] = index === overlap - 1 ? 0 : tail / normalization;
    }
    for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
      const samples = buffer.getChannelData(channel);
      const output = result.getChannelData(channel);
      output.set(samples.subarray(start, end));
      for (let index = 0; index < overlap; index++) {
        output[length - overlap + index] = samples[end - overlap + index] * tailGains[index] + samples[start + index] * headGains[index];
      }
    }
    return { buffer: result, loopStart: overlap / buffer.sampleRate, loopEnd: result.duration };
  }

  const music = Object.freeze({
    jazz: Object.freeze({ crossfadeSeconds: 2, trimBelowDb: -16 }),
    barbershop: Object.freeze({ crossfadeSeconds: 2, trimBelowDb: -16 }),
    greenhouse: Object.freeze({ crossfadeSeconds: 2, trimBelowDb: -16 }),
    industrial: Object.freeze({ crossfadeSeconds: 0.05 }),
    ending: Object.freeze({ crossfadeSeconds: 1 }),
    map: Object.freeze({ crossfadeSeconds: 0.25 }),
  });
  window.UntorraAudioLoops = Object.freeze({ prepare, music });
}());
