/** Link de convite para a sala. Mantém ?signal=... (servidor de sinalização de teste) se estiver em uso. */
export function joinUrl(code: string): string {
  const signal = sessionStorage.getItem('signal');
  return `${location.origin}/j/${code}${signal ? `?signal=${encodeURIComponent(signal)}` : ''}`;
}

export async function shareInvite(code: string): Promise<'shared' | 'copied' | 'failed'> {
  const url = joinUrl(code);
  const data = { title: 'Caso Hong Kong', text: `Entre na sala ${code}`, url };
  try {
    if (navigator.share) {
      await navigator.share(data);
      return 'shared';
    }
    await navigator.clipboard.writeText(url);
    return 'copied';
  } catch {
    return 'failed';
  }
}
