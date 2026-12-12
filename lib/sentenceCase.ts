/* A label stored in capitals, shown in sentence case (#2875 slop polish, M6 item 1): "LIVE DATA" reads "Live data". Scripts without case (Korean, Chinese, Arabic) are unchanged. Only for
   labels that hold no acronym: it lowercases everything after the first letter. */
export const sentenceCase = (s: string): string => s.charAt(0) + s.slice(1).toLowerCase();
