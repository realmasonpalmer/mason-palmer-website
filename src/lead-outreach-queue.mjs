// Selection and order are borrowed from the visible board/table, not a global lead list.
export function outreachEligible(record, mode) {
  if (!record?.tools || record.b2cReply || !["b2b", "b2c"].includes(record.kind) || !["B2B","B2C"].includes(record.type)) return false;
  if (["archived","closed","not_now","not_moving_forward","replied","conversation","booked","paid","won","client","lost"].includes(String(record.stage || "").toLowerCase())) return false;
  if (mode === "email") return /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(record.email || "");
  if (mode !== "call" && mode !== "text") return false;
  return /^\+?\d{10,15}$/.test(String(record.phone || "").replace(/[\s().-]/g, ""));
}

export function outreachIdentity(record) {
  const phone = String(record?.phone || "").replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "");
  const email = String(record?.email || "").trim().toLowerCase();
  return [record?.kind && record?.id ? record.kind + ":" + record.id : "", phone ? "phone:" + phone : "", email ? "email:" + email : ""].filter(Boolean);
}

export function nextOutreachRow(rows, current, mode, visited = new Set()) {
  if (!outreachEligible(current, mode)) return null;
  const identity = outreachIdentity(current), at = rows.findIndex(row => row.current);
  if (at < 0) return null;
  return rows.slice(at + 1).find(row => !row.hidden && row.record?.type === current.type &&
    outreachEligible(row.record, mode) && !outreachIdentity(row.record).some(key => identity.includes(key) || visited.has(key))) || null;
}
