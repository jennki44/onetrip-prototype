/** Delete needs the trip name typed exactly; ignore only outer spaces and Unicode form differences (e.g. typed accents). */
export function namesMatch(typed: string, name: string) {
  return typed.trim().normalize("NFC") === name.trim().normalize("NFC") && name.trim().length > 0;
}
