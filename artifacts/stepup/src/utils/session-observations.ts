/**
 * Reads a labeled value from the backward-compatible marker format stored in
 * the sessions.observations text field.
 */
export function readObservationField(observations: string, label: string): string {
  const marker = `**${label}:**`;
  const markerStart = observations.indexOf(marker);
  if (markerStart < 0) return "";
  const valueStart = markerStart + marker.length;
  const remaining = observations.slice(valueStart).replace(/^\s*/, "");
  const nextMarker = remaining.search(/\n\*\*[^*\n]+:\*\*/);
  return (nextMarker >= 0 ? remaining.slice(0, nextMarker) : remaining).trim();
}