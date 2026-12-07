import type { GlossaryEntry, Language } from "@shared/contracts";
import { t } from "../i18n";
import { tokens } from "../theme/tokens";

/** Terms collected for this document (English ↔ 中文). */
export function GlossaryView({ language, entries }: { language: Language; entries: GlossaryEntry[] }) {
  if (entries.length === 0) return <p style={{ color: tokens.color.muted }}>{t(language, "glossaryEmpty")}</p>;
  return (
    <table style={{ borderCollapse: "collapse", width: "100%", fontSize: tokens.font.size.body }}>
      <tbody>
        {entries.map((entry) => (
          <tr key={`${entry.en}|${entry.zh}`} style={{ borderBottom: `1px solid ${tokens.color.line}` }}>
            <td style={{ padding: "4px 8px" }}>{entry.en}</td>
            <td style={{ padding: "4px 8px" }}>{entry.zh}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
