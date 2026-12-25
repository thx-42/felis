/** A steady hue for something that has no colour of its own: a room, a project, a person. */
export function hueFor(id: string): number {
  let sum = 0;
  for (const letter of id) sum = (sum * 31 + letter.charCodeAt(0)) % 100_003;
  return (sum % 24) * 15;
}
