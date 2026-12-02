import "server-only";
import sanitizeHtml from "sanitize-html";

/**
 * Deja solo el formato que ofrece el editor del reglamento. Se aplica al
 * guardar y otra vez al mostrar: nunca se renderiza HTML sin limpiar.
 */
export function sanitizeRichText(html: string) {
  return sanitizeHtml(html, {
    allowedTags: ["p", "br", "strong", "b", "em", "i", "u", "s", "h2", "h3", "ul", "ol", "li", "blockquote", "hr", "a", "code"],
    // target/rel los fija transformTags (pisa lo que venga del editor).
    allowedAttributes: { a: ["href", "target", "rel"] },
    allowedSchemes: ["http", "https", "mailto"],
    transformTags: {
      a: (tagName, attribs) => ({ tagName, attribs: { ...attribs, target: "_blank", rel: "noopener noreferrer nofollow" } }),
    },
    allowedSchemesAppliedToAttributes: ["href"],
  }).trim();
}

/** ¿El HTML tiene texto de verdad? ("<p></p>" del editor vacío no cuenta.) */
export function hasText(html: string) {
  return sanitizeHtml(html, { allowedTags: [], allowedAttributes: {} }).trim().length > 0;
}
