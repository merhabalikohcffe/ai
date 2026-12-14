import type { DeviceSpec } from '@/lib/device';

export interface TerminalResult {
  output: string;
}

type FullRunner = (spec: DeviceSpec | null, summary: string, arg: string) => Promise<TerminalResult> | TerminalResult;

const HELP_LINES = `Kullanılabilir güvenli komutlar:
  help              Bu listeyi gösterir
  sysinfo           Cihaz özetini gösterir
  uname -a          İşletim sistemi bilgisini gösterir
  cpu               İşlemci çekirdek sayısını gösterir
  mem / free -h     Bellek bilgisini gösterir
  gpu               Ekran kartı bilgisini gösterir
  battery           Pil durumunu gösterir
  network / ifconfig Ağ bağlantısı bilgisini gösterir
  screen            Ekran çözünürlüğünü gösterir
  date              Geçerli tarih ve saati gösterir
  echo <metin>      Yazdığın metni geri yazdırır
  whoami            Oturum bilgisini gösterir
  clear             Terminali temizler (arayüzde kullanılır)
Diğer komutlar bu korumalı ortamda çalışmaz.`;

function fmtBytes(gb: number | null): string {
  if (gb === null || gb === undefined) return 'bilinmiyor';
  return `${gb} GB`;
}

function fmtBattery(spec: DeviceSpec | null): string {
  if (!spec?.battery) return 'pil bilgisi yok (masaüstü cihaz ya da izin verilmedi)';
  const state = spec.battery.charging ? 'şarj oluyor' : 'şarjda değil';
  return `%${spec.battery.level} (${state})`;
}

type FullRunner = (spec: DeviceSpec | null, summary: string, arg: string) => Promise<TerminalResult> | TerminalResult;

const RUNNERS: Record<string, FullRunner> = {
  help: () => ({ output: HELP_LINES }),
  sysinfo: (_spec, summary) => ({ output: summary || 'Cihaz bilgisi henüz okunamadı.' }),
  'uname': (spec, _s, arg) => {
    if (arg.trim() !== '-a') return { output: `uname: desteklenen biçim: uname -a` };
    return {
      output: spec
        ? `${spec.os} · ${spec.browser} · ${spec.deviceType}`
        : 'Cihaz bilgisi henüz okunamadı.',
    };
  },
  cpu: (spec) => ({
    output: spec ? `${spec.cores} çekirdek` : 'Çekirdek bilgisi okunamadı.',
  }),
  mem: (spec) => ({
    output: spec ? `Bellek: yaklaşık ${fmtBytes(spec.memoryGB)}` : 'Bellek bilgisi okunamadı.',
  }),
  'free': (spec, _s, arg) => {
    if (!arg.trim().startsWith('-h')) return { output: 'free: desteklenen biçim: free -h' };
    return RUNNERS.mem(spec, '', '');
  },
  gpu: (spec) => ({
    output: spec?.gpu ? `Ekran kartı: ${spec.gpu}` : 'Ekran kartı bilgisi okunamadı (WebGL desteklenmiyor olabilir).',
  }),
  battery: (spec) => ({ output: `Pil: ${fmtBattery(spec)}` }),
  network: (spec) => ({
    output: spec?.network ? `Bağlantı: ${spec.network}` : 'Ağ bilgisi okunamadı.',
  }),
  ifconfig: (spec) => ({ output: RUNNERS.network(spec, '', '').output }),
  screen: (spec) => ({
    output: spec
      ? `Ekran: ${spec.screen} (pencere: ${spec.viewport}, ölçek: ${spec.pixelRatio}x)`
      : 'Ekran bilgisi okunamadı.',
  }),
  date: () => ({ output: new Date().toLocaleString('tr-TR') }),
  whoami: () => ({ output: 'nora-terminal (korumalı oturum)' }),
  echo: (_spec, _s, arg) => ({ output: arg.trim() || '' }),
};

export function runTerminalCommand(input: string, spec: DeviceSpec | null, summary: string): TerminalResult {
  const raw = input.trim();
  if (!raw) return { output: '' };
  const [cmd, ...rest] = raw.split(/\s+/);
  const arg = raw.slice(cmd.length).trim();
  const runner = RUNNERS[cmd.toLowerCase()] ?? RUNNERS[cmd];
  if (!runner) {
    return {
      output: `${cmd}: komut bulunamadı. Bu terminal yalnızca güvenli tanı komutlarını çalıştırır. Liste için: help`,
    };
  }
  return runner(spec, summary, arg);
}

export const TERMINAL_SUGGESTIONS = ['help', 'sysinfo', 'uname -a', 'gpu', 'battery', 'network', 'screen', 'date'];
