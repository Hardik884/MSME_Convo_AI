// Saving notes from a chat message costs one AI request. Most questions and requests
// ("what should she do about pricing?", "write a message to her supplier") contain nothing new
// about the enterprise, so for those the request is skipped. When unsure, notes are saved.

// Numbers, money and quantities are always worth saving.
const INFO =
  /\d|₹|\b(rs|lakh|lac|crore|cr|hazar|hazaar|thousand|hundred|percent|kg|litre|liter|dozen)\b/i;

// The start of a question or a request (English, Hinglish, Hindi and Marathi). Words that also
// start ordinary statements ("No, she…", "Has a shop…") are left out.
const ASK =
  /^(what|whats|what's|how|why|when|where|which|who|whom|whose|is|are|do|does|did|can|could|should|would|shall|please|pls|write|draft|make|create|prepare|give|list|show|suggest|explain|summarise|summarize|compare|tell|find|help|calculate|estimate|translate|kya|kaise|kyon|kyun|kyu|kab|kahan|kaun|kitna|kitne|kitni|batao|bataiye|bolo|likho|banao|samjhao|क्या|कैसे|क्यों|कब|कहाँ|कौन|कितना|कितने|कितनी|बताओ|बताइए|लिखो|बनाओ|काय|कसे|कसा|कधी|कुठे|किती|सांगा)(?=[\s,?!.:]|$)/i;

// A short reply with nothing in it.
const ACK =
  /^(thanks|thank you|thx|ok|okay|sure|great|good|nice|yes|no|hmm|got it|shukriya|dhanyavad|धन्यवाद)[\s.!]*$/i;

/** False when the message is only questions or requests with no numbers in it. */
export function needsExtraction(text: string): boolean {
  if (INFO.test(text)) return true;
  if (ACK.test(text.trim())) return false;
  const sentences = text
    .split(/(?<=[.?!।])\s+|\n+/)
    .map((s) => s.trim())
    .filter(Boolean);
  return !sentences.every(
    (s) => s.endsWith("?") || ASK.test(s.replace(/^[^\p{L}]+/u, "")),
  );
}
