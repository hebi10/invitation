'use client';

import { useState } from 'react';
import { guideSlots, parkingAddress, readSlot, type GuideRow } from '@/contracts/weddingGuide';
import { copyTextToClipboard } from '@/utils/copyTextToClipboard';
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
          const title = lines[0].slice(1, -1).trim();
          const isLot = title.endsWith('주차장');
          return (
            <span key={i} data-parking-note={isLot ? '' : undefined} className={isLot ? contentStyles.parkingNote : undefined}>
              <span className={contentStyles.guideHeading} role="heading" aria-level={4}>{isLot ? title : lines[0]}</span>
              {blocks[i + 1]?.kind === 'list' ? <DirectionList lines={blocks[i + 1].lines} /> : null}
            </span>
          );
        }
        if (blocks[i - 1]?.kind === 'heading') return null;
        return <DirectionList key={i} lines={lines} />;
      })}
    </span>
  );
}

function DirectionList({ lines }: { lines: string[] }) {
  return <span role="list" className={contentStyles.guideList}>
    {lines.map((line, i) => {
      const marker = line.match(guideBullet)?.[0] ?? '';
      return <span key={i} role="listitem" className={contentStyles.guideItem}>
        <span>{!marker || /^[▶▷▸●▪◆]$/.test(marker) ? '•' : marker}</span>{' '}
        <span>{line.slice(marker.length).trimStart()}</span>
      </span>;
    })}
  </span>;
}

function ParkingAddress({ value }: { value: string }) {
  const [status, setStatus] = useState<'idle' | 'copied' | 'manual'>('idle');
  async function copy() {
    const copied = await copyTextToClipboard(value).catch(() => false);
    setStatus(copied ? 'copied' : 'manual');
  }
  return <>
    <div className={contentStyles.parkingAddress}>
      <span>{value}</span>
      <button type="button" aria-label="주차장 주소 복사" onClick={copy}>복사</button>
    </div>
    <span role="status" className={contentStyles.copyStatus}>
      {status === 'copied' ? '주차장 주소를 복사했습니다.' : status === 'manual' ? '주소를 선택해 직접 복사해 주세요.' : ''}
    </span>
  </>;
}

const [, lotSlot, ticketSlot] = guideSlots('venueGuide');

function ParkingTicket({ value }: { value: string }) {
  const time = value.match(/(?:\d+\s*시간(?:\s*\d+\s*분)?|\d+\s*분)\s*무료\s*주차/);
  if (!time || time.index === undefined) return <Directions value={value} />;
  return <span>{value.slice(0, time.index)}<b>{time[0]}</b>{value.slice(time.index + time[0].length)}</span>;
}

function TicketDetails({ time, method }: { time: string; method: string }) {
  if (!time) return <span>{method}</span>;
  const duration = <b>{time}{/무료\s*주차/.test(time) ? '' : ' 무료주차'}</b>;
  // Keep the writer's exact wording on either side of the duration.
  const registration = method.match(/^(.*에서\s+)(등록(?:해요|합니다|하세요|해 주세요)?[.!]?)$/);
  if (registration) return <span>{registration[1]}{duration} {registration[2]}</span>;
  return <span>{duration}{method ? ' · ' : ''}{method}</span>;
}

function VenueItem({ item, lotName }: { item: GuideRow; lotName?: string }) {
  const lot = readSlot(lotSlot, item);
  if (lot) {
    const details = lot.flatMap((text, i) => i > 0 && text ? [lotSlot.fields[i].label + ' : ' + text] : []);
    return <li data-parking-note="" className={contentStyles.parkingNote}>
      <strong>{lot[0] || '공영주차장'}</strong>
      {details.length ? <DirectionList lines={details} /> : null}
    </li>;
  }
  const address = parkingAddress(item);
  const ticket = readSlot(ticketSlot, item);
  const title = item.title === '주차장 주소' && lotName ? lotName + ' 주소'
    : item.title === '주차' ? '주차 안내' : item.title;
  return <li>
    {title ? <strong>{title}</strong> : null}
    {address ? <ParkingAddress key={address} value={address} /> : ticket ? (
      <TicketDetails time={ticket[0]} method={ticket[1]} />
    ) : item.title === '주차권 안내' ? <ParkingTicket value={item.content} />
      : item.content ? <Directions value={item.content} /> : null}
  </li>;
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
  const lots = model.venueGuide.filter(item => readSlot(lotSlot, item));
  const lotName = lots.length === 1 ? readSlot(lotSlot, lots[0])?.[0] : undefined;
  const wreathItems = model.wreathGuide.map(({ title, content }) => ({
    title: ['화환', '화환안내'].includes(title.replace(/\s/g, '')) ? '' : title,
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
                <VenueItem key={`${guide.title}-${index}`} item={guide} lotName={lotName} />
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
