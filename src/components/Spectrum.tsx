import React from 'react';
import { Box, Text } from 'ink';

interface SpectrumProps {
  spectrumData: { bass: number[], mid: number[], treble: number[] };
  currentTime: number;
  width: number;
  height?: number;
  color?: string;
}

const BAR_CHARS = [' ', '▂', '▃', '▄', '▅', '▆', '▇', '█'];

/**
 * Real-time Bouncing Spectrum Analyzer.
 * High-performance version using string-based pillars and temporal smoothing.
 */
export const Spectrum = React.memo(({ 
  spectrumData, 
  currentTime, 
  width, 
  height = 5,
  color = '#00ffff'
}: SpectrumProps) => {
  if (!spectrumData.mid.length) return null;

  // Track heights and time for frame-independent smoothing (Gravity)
  const lastHeightsRef = React.useRef<number[]>([]);
  const lastTimeRef = React.useRef<number>(performance.now());

  const now = performance.now();
  const deltaTime = now - lastTimeRef.current;
  lastTimeRef.current = now;

  // 1 sample per 50ms (20fps logic from AudioPlayer) 
  const samplesPerMs = 1 / 50; 
  const currentIndex = Math.floor(currentTime * samplesPerMs);
  
  // Fill 100% of available width seamlessly
  const availableWidth = Math.floor(width);
  const numBars = Math.min(availableWidth, 90); 
  const columns = [];

  // Initialize ref if empty or width changed
  if (lastHeightsRef.current.length !== numBars) {
    lastHeightsRef.current = new Array(numBars).fill(0);
  }

  // Pre-calculate the base values for this frame
  // Slightly lowered powers (0.45-0.65) to greatly amplify the energy, making it much more reactive
  const bassVal = Math.pow(spectrumData.bass[currentIndex] || 0, 0.45);
  const midVal = Math.pow(spectrumData.mid[currentIndex] || 0, 0.55);
  const trebleVal = Math.pow(spectrumData.treble[currentIndex] || 0, 0.65);

  // High FPS normalize ratio
  const dtRatio = Math.max(0.1, Math.min(2.0, deltaTime / 16.6));

  for (let i = 0; i < numBars; i++) {
    // 0 to 1 normalized position along the spectrum
    const ratio = i / (numBars - 1 + 0.001); 
    
    // ── 1. Avee-Style Continuous Frequency Curve (Spatial Interpolation) ──
    let curveValue: number;
    if (ratio < 0.5) {
      // Interpolate smoothly between Bass and Mid
      const localRatio = ratio / 0.5;
      const mu2 = (1 - Math.cos(localRatio * Math.PI)) / 2;
      curveValue = bassVal * (1 - mu2) + midVal * mu2;
    } else {
      // Interpolate smoothly between Mid and Treble
      const localRatio = (ratio - 0.5) / 0.5;
      const mu2 = (1 - Math.cos(localRatio * Math.PI)) / 2;
      curveValue = midVal * (1 - mu2) + trebleVal * mu2;
    }

    // ── 2. Independent Bar Peaks (Break Uniformity) ──
    // The user noted all columns looked the same. We break the smooth uniform wave 
    // by giving each bar its own "resonant" behavior to simulate a true 64-band FFT.
    
    // Static Jaggedness: Gives the spectrum that classic spiky FFT shape
    const staticJaggedness = 0.65 + 0.35 * Math.abs(Math.sin(i * 13.73 + 4.1)); 
    
    // Dynamic Turbulence: Makes adjacent bars bounce slightly out of sync
    const turbulence = 0.2 * Math.sin((currentTime / 60) + i * 0.85);

    // Apply the variances so every single bar behaves differently based on the base audio curve
    let targetIntensity = curveValue * staticJaggedness * (1 + turbulence);
    targetIntensity = Math.min(1, targetIntensity * 1.5); // Boost to hit higher peaks

    // ── EDGE TAPERING (Window Function) ──
    // Smoothly fade out the absolute left and right edges so it doesn't look "cut off" (bị cắt)
    let edgeFade = 1;
    if (ratio < 0.15) {
      edgeFade = Math.sin((ratio / 0.15) * (Math.PI / 2)); // Smooth curve from 0 to 1
    } else if (ratio > 0.85) {
      edgeFade = Math.sin(((1 - ratio) / 0.15) * (Math.PI / 2)); // Smooth curve from 1 to 0
    }
    targetIntensity *= edgeFade;

    // ── 3. Fluid Physics (Avee's Viscous EMA Motion) ──
    let currentHeight = lastHeightsRef.current[i] || 0;
    
    if (targetIntensity > currentHeight) {
      // Faster Attack: Jump intensely on the beat for better responsiveness
      const attackFactor = Math.min(1, 0.65 * dtRatio);
      currentHeight = currentHeight + (targetIntensity - currentHeight) * attackFactor;
    } else {
      // Faster Decay: Fall dynamically so the bouncy movement isn't stifled, but still smooth
      const decayFactor = Math.min(1, 0.16 * dtRatio);
      currentHeight = currentHeight - (currentHeight - targetIntensity) * decayFactor;
      // Minus a tiny absolute gravity so it doesn't float near zero forever
      currentHeight -= 0.008 * dtRatio;
    }
    
    // Noise floor (damping tiny vibrations near 0)
    currentHeight = Math.max(0, currentHeight);
    
    lastHeightsRef.current[i] = currentHeight;
    const normalizedValue = Math.min(1, currentHeight);

    // ── Build Pillar String (High Efficiency) ──
    const totalSlices = height * (BAR_CHARS.length - 1);
    const filledSlices = Math.floor(normalizedValue * totalSlices);
    
    const lines = [];
    for (let h = 0; h < height; h++) {
      const startSlice = h * (BAR_CHARS.length - 1);
      const remainingSlices = filledSlices - startSlice;
      
      if (remainingSlices >= (BAR_CHARS.length - 1)) {
        lines.push(BAR_CHARS[BAR_CHARS.length - 1]); // Full 
      } else if (remainingSlices > 0) {
        lines.push(BAR_CHARS[remainingSlices]); // Partial
      } else {
        lines.push(' '); // Empty
      }
    }

    // Join with newlines and reverse to grow from bottom up
    const pillarString = lines.reverse().join('\n');

    columns.push(
      <Text key={i} color={color}>
        {pillarString}
      </Text>
    );
  }

  return (
    <Box flexDirection="row" justifyContent="center" height={height}>
      <Box flexDirection="row" alignItems="flex-end" gap={0}>
        {columns}
      </Box>
    </Box>
  );
});
