/**
 * Enlaces para llamar o escribir desde la app. Solo llevan el teléfono o el correo:
 * si en el campo se coló algo más («ext. 22», «?cc=…», espacios), no pasa al enlace.
 * Con dos teléfonos en el mismo campo («91 555 12 34 / 600 11 22 33») se llama al primero.
 */
export function telUrl(phone: string): string {
  const main = phone.split(/[a-zA-Z/,;]/)[0];
  return `tel:${main.replace(/[^\d+]/g, '')}`;
}

export function mailtoUrl(email: string): string {
  return `mailto:${email.trim().split(/[?#]/)[0].replace(/\s+/g, '')}`;
}
