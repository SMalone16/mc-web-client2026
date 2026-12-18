// Only local hints. Touch is not a proxy for performance or mouse availability.
export function classroomGraphics (device, weakGpu = false) {
  const chromeOS = /\b(?:cros|chrome\s?os)\b/i.test(device.userAgent + ' ' + (device.userAgentData?.platform || ''))
  const limited = chromeOS || weakGpu || device.hardwareConcurrency <= 4 || device.deviceMemory <= 4
  const shared = {
    frameLimit: 60, backgroundRendering: '5fps', autoSmoothness: true,
    rendererMeshersCountOverride: null, rendererSmartCull: true,
    renderEntities: true, disableBlockEntityTextures: false, renderDebug: 'none',
    bloom: false, motionBlur: false, godRays: false, vignette: false
  }
  if (limited) {
    return {
      ...shared, renderDistance: 2, rendererWorldPerformance: 'low-energy',
      renderResolution: '1x', preserveDrawingBuffer: false, chunkFadeMs: 0,
      sunShadows: 'off', colorGrading: 'off', antialiasing: 'off',
      animatedTextures: 'off', smoothLighting: false, entityLighting: false,
      cloudsRendering: false, starfieldRendering: false, wavingGrass: false
    }
  }
  return {
    ...shared, renderDistance: 4, rendererWorldPerformance: 'normal',
    renderResolution: 'auto', chunkFadeMs: 350, sunShadows: 'normal', sunShadowsDistance: 48,
    colorGrading: 'warm', antialiasing: 'fxaa', animatedTextures: 'smooth',
    smoothLighting: true, entityLighting: true, cloudsRendering: true,
    starfieldRendering: true, wavingGrass: true
  }
}
