import type { WeddingStoredContentModel } from './weddingStoredContentModel';
import contentStyles from './WeddingStoredContent.module.css';

type WeddingStoredContentProps = {
  className?: string;
  model: WeddingStoredContentModel;
  titleClassName?: string;
};

function buildPhoneHref(value: string) {
  const phone = value.replace(/[^\d+]/g, '');
  return phone ? `tel:${phone}` : '';
}

const guideBullet = /^(?:[▶▷▸•●▪◆※]|[-*](?=\s)|\d+[.)](?=\s))/;
const guideHeading = /^(?:<[^<>\n]+>|\[[^\]\n]+\])$/;

// Keep ordinary manual breaks. In pasted lists a blank line can separate
// fragments of the same sentence or bullet, even its parenthesized duration.
function displayDirections(value: string) {
  const text = value.replace(/\r\n?/g, '\n');
  const lines = text.split(/\n(?:[ \t]*\n)+/).map(line => line.trim());
  // A single blank line is an intentional paragraph break in the mobile editor.
  if (lines.length < 3) return text.replace(/\n(?:[ \t]*\n){2,}/g, '\n\n');
  if (!lines.some(line => guideBullet.test(line))) return lines.join('\n');

  return lines.reduce((text, line, index) => {
    const previous = lines[index - 1];
    const newLine = guideBullet.test(line) || guideHeading.test(line) || guideHeading.test(previous) ||
      /[.!?。！？:：]$/.test(previous) || line.includes('\n');
    return text + (newLine ? '\n' : ' ') + line;
  });
}

function Directions({ value }: { value: string }) {
  const blocks: { kind: 'heading' | 'list' | 'text'; lines: string[] }[] = [];
  for (const line of displayDirections(value).split('\n')) {
    const kind = guideHeading.test(line) ? 'heading' : guideBullet.test(line) ? 'list' : 'text';
    const last = blocks[blocks.length - 1];
    if (kind !== 'heading' && last?.kind === kind) last.lines.push(line);
    else blocks.push({ kind, lines: [line] });
  }

  return (
    <span>
      {blocks.map(({ kind, lines }, i) => {
        if (kind === 'text') return lines.join('\n');
        if (kind === 'heading') {
          return <span key={i} className={contentStyles.guideHeading} role="heading" aria-level={4}>{lines[0]}</span>;
        }
        return (
          <span key={i} role="list" className={contentStyles.guideList}>
            {lines.map((line, j) => {
              const marker = line.match(guideBullet)?.[0] ?? '';
              return (
                <span key={j} role="listitem" className={contentStyles.guideItem}>
                  <span>{marker}</span>{' '}<span>{line.slice(marker.length).trimStart()}</span>
                </span>
              );
            })}
          </span>
        );
      })}
    </span>
  );
}

export function WeddingStoredContent({
  className,
  model,
  titleClassName,
}: WeddingStoredContentProps) {
  const hasContent = Boolean(
    model.reception ||
      model.venueGuide.length ||
      model.wreathGuide.length ||
      model.mapDescription ||
      model.ceremonyContact ||
      model.mapHref
  );
  const phoneHref = buildPhoneHref(model.ceremonyContact);
  const wreathItems = model.wreathGuide.map(({ title, content }) => ({
    title: title.replace(/\s/g, '') === '화환안내' ? '' : title,
    content,
  })).filter(item => item.title || item.content);

  if (!hasContent) {
    return null;
  }

  return (
    <section
      className={className}
      data-wedding-compatibility-section="stored-content"
      aria-labelledby="wedding-stored-content-title"
    >
      <h2 id="wedding-stored-content-title" className={titleClassName}>
        예식 추가 안내
      </h2>
      <div className={contentStyles.content}>
        {model.reception ? (
          <div className={contentStyles.group}>
            <h3>피로연</h3>
            <dl className={contentStyles.facts}>
              {model.reception.time ? (
                <div>
                  <dt>시간</dt>
                  <dd>{model.reception.time}</dd>
                </div>
              ) : null}
              {model.reception.location ? (
                <div>
                  <dt>장소</dt>
                  <dd>{model.reception.location}</dd>
                </div>
              ) : null}
            </dl>
          </div>
        ) : null}

        {model.venueGuide.length > 0 ? (
          <div className={contentStyles.group} data-venue-guides="">
            <h3>교통 · 방문 안내</h3>
            <ul className={contentStyles.guides}>
              {model.venueGuide.map((guide, index) => (
                <li key={`${guide.title}-${index}`}>
                  {guide.title ? <strong>{guide.title}</strong> : null}
                  {guide.content ? <Directions value={guide.content} /> : null}
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {model.wreathGuide.length > 0 ? (
          <div className={contentStyles.group} data-wreath-guides="">
            <h3>화환 안내</h3>
            {wreathItems.length === 1 && !wreathItems[0].title ? (
              <p className={contentStyles.description}>{wreathItems[0].content}</p>
            ) : wreathItems.length > 0 ? (
              <ul className={contentStyles.guides}>
                {wreathItems.map((guide, index) => (
                  <li key={`${guide.title}-${index}`}>
                    {guide.title ? <strong>{guide.title}</strong> : null}
                    {guide.content ? <span>{guide.content}</span> : null}
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : null}

        {model.mapDescription ? (
          <div className={contentStyles.group}>
            <h3>오시는 길 안내</h3>
            <p className={contentStyles.description}>{model.mapDescription}</p>
          </div>
        ) : null}

        {model.ceremonyContact || model.mapHref ? (
          <div className={contentStyles.group}>
            <h3>위치와 문의</h3>
            {model.ceremonyContact ? <p>{model.ceremonyContact}</p> : null}
            <div className={contentStyles.actions}>
              {phoneHref ? (
                <a
                  className={contentStyles.action}
                  href={phoneHref}
                  aria-label="예식장에 전화하기"
                >
                  전화 문의
                </a>
              ) : null}
              {model.mapHref ? (
                <a
                  className={contentStyles.action}
                  href={model.mapHref}
                  target="_blank"
                  rel="noreferrer"
                >
                  지도에서 위치 확인
                </a>
              ) : null}
            </div>
          </div>
        ) : null}
      </div>
    </section>
  );
}
