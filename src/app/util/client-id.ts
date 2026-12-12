const KEY = 'dmhk.clientId';
/** Id estável deste aparelho/navegador; identifica o jogador entre recargas. */
export function clientId(): string {
  let id = localStorage.getItem(KEY);
  if (!id) {
    id = crypto.randomUUID();
    localStorage.setItem(KEY, id);
  }
  return id;
}
