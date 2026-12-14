import termsText from '../../../會員條款.md?raw';

const lines = termsText.trim().split(/\r?\n/).map(line => line.trim()).filter(Boolean);
export const termsAvailable = lines.length > 0;

export function MemberTerms() {
  return <div className="member-terms-copy">
    {lines.map((line, index) =>
      index === 0 || /^第[一二三四五六七八九十]+條[：:]/.test(line)
        ? <h3 key={index}>{line}</h3>
        : <p key={index}>{line}</p>
    )}
  </div>;
}
