export interface BatteryInfo {
  level: number;
  charging: boolean;
}

export interface DeviceSpec {
  deviceType: string;
  os: string;
  browser: string;
  screen: string;
  viewport: string;
  pixelRatio: number;
  cores: number | null;
  memoryGB: number | null;
  gpu: string;
  battery: BatteryInfo | null;
  network: string;
  touch: boolean;
  language: string;
  timezone: string;
}

function detectBrowser(ua: string): string {
  if (/Edg\//.test(ua)) return 'Microsoft Edge';
  if (/OPR\//.test(ua)) return 'Opera';
  if (/SamsungBrowser/.test(ua)) return 'Samsung Internet';
  if (/Firefox\//.test(ua)) return 'Firefox';
  if (/Chrome\//.test(ua)) return 'Chrome';
  if (/Safari\//.test(ua)) return 'Safari';
  return 'Bilinmeyen tarayıcı';
}

function detectOS(ua: string): string {
  if (/Windows NT 11/.test(ua)) return 'Windows 11';
  if (/Windows NT 10/.test(ua)) return 'Windows 10';
  if (/Windows/.test(ua)) return 'Windows';
  if (/Android/.test(ua)) {
    const m = ua.match(/Android ([\d.]+)/);
    return `Android ${m ? m[1] : ''}`.trim();
  }
  if (/iPhone|iPad|iPod/.test(ua)) {
    const m = ua.match(/OS (\d+_\d+)/);
    return `iOS ${m ? m[1].replace('_', '.') : ''}`.trim();
  }
  if (/Mac OS X/.test(ua)) {
    const m = ua.match(/Mac OS X ([\d_.]+)/);
    return `macOS ${m ? m[1].replace(/_/g, '.') : ''}`.trim();
  }
  if (/Linux/.test(ua)) return 'Linux';
  return 'Bilinmeyen işletim sistemi';
}

function detectDeviceType(ua: string): string {
  if (/iPad|Tablet/.test(ua)) return 'Tablet';
  if (/Mobi|iPhone|Android/.test(ua)) return 'Telefon';
  if (navigator.maxTouchPoints > 1 && /Mac/.test(ua)) return 'Tablet';
  return 'Bilgisayar';
}

function detectGpu(): string {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl') as WebGLRenderingContext | null;
    if (!gl) return 'WebGL desteklenmiyor';
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    if (ext) {
      const renderer = gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) as string;
      if (renderer) return renderer;
    }
    return gl.getParameter(gl.RENDERER) as string;
  } catch {
    return 'Tespit edilemedi';
  }
}

function detectNetwork(): string {
  const conn = (navigator as { connection?: { effectiveType?: string; downlink?: number } }).connection;
  if (!conn?.effectiveType) return 'Bilinmiyor';
  const type = conn.effectiveType.toUpperCase();
  return conn.downlink ? `${type} (~${conn.downlink} Mbps)` : type;
}

export async function getDeviceSpec(): Promise<DeviceSpec> {
  const ua = navigator.userAgent;
  let battery: BatteryInfo | null = null;
  try {
    const getBattery = (navigator as unknown as { getBattery?: () => Promise<{ level: number; charging: boolean }> }).getBattery;
    if (getBattery) {
      const b = await getBattery();
      battery = { level: Math.round(b.level * 100), charging: b.charging };
    }
  } catch {
    battery = null;
  }

  return {
    deviceType: detectDeviceType(ua),
    os: detectOS(ua),
    browser: detectBrowser(ua),
    screen: `${screen.width} × ${screen.height}`,
    viewport: `${window.innerWidth} × ${window.innerHeight}`,
    pixelRatio: Math.round((window.devicePixelRatio || 1) * 100) / 100,
    cores: navigator.hardwareConcurrency ?? null,
    memoryGB: (navigator as { deviceMemory?: number }).deviceMemory ?? null,
    gpu: detectGpu(),
    battery,
    network: detectNetwork(),
    touch: 'ontouchstart' in window || navigator.maxTouchPoints > 0,
    language: navigator.language,
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  };
}

export function deviceSummary(spec: DeviceSpec): string {
  const lines = [
    `Cihaz türü: ${spec.deviceType}`,
    `İşletim sistemi: ${spec.os}`,
    `Tarayıcı: ${spec.browser}`,
    `Ekran: ${spec.screen} (${spec.pixelRatio}x piksel oranı)`,
  ];
  if (spec.cores) lines.push(`İşlemci çekirdeği: ${spec.cores}`);
  if (spec.memoryGB) lines.push(`RAM: ~${spec.memoryGB} GB`);
  lines.push(`Grafik birimi: ${spec.gpu}`);
  if (spec.battery) {
    lines.push(`Pil: %${spec.battery.level}${spec.battery.charging ? ' (şarj oluyor)' : ''}`);
  }
  lines.push(`Ağ: ${spec.network}`);
  lines.push(`Dil: ${spec.language} · Saat dilimi: ${spec.timezone}`);
  return lines.join('\n');
}
