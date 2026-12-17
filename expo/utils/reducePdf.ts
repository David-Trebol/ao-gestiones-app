/** En iOS/Android no se reducen los PDF (la versión web está en reducePdf.web.ts) */
export async function reducePdf(_blob: Blob, _onPage?: (page: number, total: number) => void): Promise<Blob | null> {
  return null;
}
