import { useState, useEffect, useRef } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import Button from "../../components/ui/Button";
import CardArtTile from "../../components/CardArtTile";
import { useDocumentTitle } from "../../lib/useDocumentTitle";
import { matchesPlayerSearch } from "../players/playerDirectory";
import { useChampionCardImages } from "../players/useChampionCardImages";
import { useCardCatalog } from "../cards/useCardCatalog";
import StoryArt, { type Banner } from "./StoryArt";
import Share from "./Share";
import "./rewind.css";

type Directory = {
  artwork?: Record<string, Banner[]>;
  portraits?: Record<string, string>;
  names: Record<string, string>;
  years: Record<string, number[]>;
  judgeYears?: Record<string, number[]>;
  generatedAt: string;
};
type Count = [string, number];
type Score = { w: number; l: number; d: number };
export type Recap = Score & {
  events: number;
  rank?: number;
  judging?: {
    events: number;
    entries: number;
    days: number;
    largest: { name: string; size: number };
    host?: Count;
  };
  lists: number;
  champion?: Count;
  roster?: string[];
  signature?: Count;
  element?: Count;
  streak: number;
  badges: string[];
  best?: { place: number; size: number; name: string };
  previous?: Score & { year: string; events: number };
  matchups?: (Score & { name: string; total: number; rate: number })[];
  rare?: { name: string; count: number; decks: number; lists: number };
  unusual?: string[];
  twin?: Score & {
    id: number; name: string; events: number; shared: number;
    similarity: number; champions: string[]; signature?: string;
    meetings?: Score & { n: number };
  };
  rival?: Score & { name: string; n: number };
};
function useRewind<T>(file: string, enabled = true) {
  return useQuery<T>({
    queryKey: ["rewind", file],
    enabled,
    retry: 1,
    staleTime: 300000,
    queryFn: async ({ signal }) => {
      const response = await fetch("/rewind-data/" + file + ".json", {
        signal,
      });
      if (!response.ok) throw Error("Rewind unavailable");
      return response.json();
    },
  });
}
export default function Rewind({ judgeOnly = false }: { judgeOnly?: boolean }) {
  useDocumentTitle("Grand Archive Rewind");
  const { year: requested, id } = useParams();
  const { data, isError, refetch } = useRewind<Directory>("index");
  const years = Object.keys(data?.years ?? {})
    .sort()
    .reverse();
  const year = requested ?? years[0];
  const valid = years.includes(year);
  const found =
    valid &&
    !!id &&
    String(Number(id)) === id &&
    data?.years[year].includes(Number(id));
  const recap = useRewind<Record<string, Recap>>(
    year + "-" + (Number(id) % 64),
    !!found,
  );
  const player = found && id && recap.data?.[id];
  return (
    <section className="rw" aria-label="Grand Archive Rewind">
      {isError || (found && recap.isError) ? (
        <div role="alert">
          Couldn’t load Rewind.{" "}
          <Button onClick={() => void (found ? recap.refetch() : refetch())}>
            Retry
          </Button>
        </div>
      ) : !data || (found && recap.isPending) ? (
        <p role="status">Gathering your year…</p>
      ) : !valid || (id && (!found || !player || (judgeOnly && !player.judging))) ? (
        <div>
          <p>
            No {judgeOnly ? "judging assignments" : "events"} found for {valid ? year : "this year"}.
          </p>
          <Link to={valid ? "/rewind/" + year : "/rewind"}>Search again →</Link>
        </div>
      ) : id && player ? (
        <Story
          key={year + ":" + id + ":" + judgeOnly}
          judgeOnly={judgeOnly || !player.events}
          welcome={year === data.generatedAt.slice(0, 4) &&
            years.every(y => y === year || !data.years[y].includes(Number(id)))}
          year={year}
          id={id}
          name={data.names[id]}
          artwork={data.artwork}
          portrait={player.champion ? data.portraits?.[player.champion[0]] : undefined}
          r={player}
        />
      ) : (
        <Lookup data={data} year={year} years={years} />
      )}
    </section>
  );
}
function Lookup({
  data,
  year,
  years,
}: {
  data: Directory;
  year: string;
  years: string[];
}) {
  const [judge, setJudge] = useState(false);
  const link = (id: number) => "/rewind/" + year + "/" + id + (judge ? "/judge/" : "/");
  const [q, setQ] = useState("");
  const navigate = useNavigate();
  const query = q.trim();
  const matches = query
    ? (judge ? data.judgeYears?.[year] ?? [] : data.years[year])
        .filter((id) =>
          /^#?\d+$/.test(query)
            ? id === Number(query.replace("#", ""))
            : matchesPlayerSearch({ id, username: data.names[id] }, query),
        )
        .sort(
          (a, b) =>
            Number(data.names[b].toLowerCase() === query.toLowerCase()) -
            Number(data.names[a].toLowerCase() === query.toLowerCase()),
        )
    : [];
  return (
    <div className="rw-lookup">
      <div className="rw-label">
        Grand Archive · Year in review
      </div>
      <h1>
        Rewind <span>{year}</span>
      </h1>
      <p>{judge ? "See the events you judged and the players you supported." : "Relive the events you played or judged."}</p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (matches.length === 1)
            navigate(link(matches[0]));
        }}
      >
        <div className="rw-modes" role="group" aria-label="Rewind section">
          <button type="button" aria-pressed={!judge} onClick={() => setJudge(false)}>Full year</button>
          <button type="button" aria-pressed={judge} onClick={() => setJudge(true)}>Judges</button>
        </div>
        <label htmlFor="rw-id">Omnidex ID or username</label>
        <div className="rw-row">
          <input
            id="rw-id"
            autoComplete="off"
            placeholder="Alex#1234"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          <select
            aria-label="Year"
            value={year}
            onChange={(e) => navigate("/rewind/" + e.target.value)}
          >
            {years.map((y) => (
              <option key={y}>{y}</option>
            ))}
          </select>
        </div>
        {query && matches.length !== 1 ? (
          <div aria-live="polite">
            {!matches.length ? (
              "No matching " + (judge ? "judges" : "players or judges") + " in " + year + "."
            ) : (
              <>
                {matches.slice(0, 4).map((id) => (
                  <Link key={id} to={link(id)}>
                    {data.names[id]} #{id} →
                  </Link>
                ))}
                {matches.length > 4 && "Type more to narrow your search."}
              </>
            )}
          </div>
        ) : (
          <Button
            className="rw-primary"
            type="submit"
            disabled={!matches.length}
          >
            {judge ? "Reveal my Judge Rewind →" : "Reveal my Rewind →"}
          </Button>
        )}
      </form>
      <small>
        Omnidex records through {data.generatedAt.slice(0, 10)} · No login
        required
      </small>
    </div>
  );
}
const rate = (s: Score) => {
  const n = s.w + s.l + s.d;
  return n ? (100 * s.w / n).toFixed(1) + "%" : "—";
};
const record = (r: Score) => r.w + " W · " + r.l + " L · " + r.d + " D";
const descriptions: Record<string, string> = {
  "Off-Meta Menace":
    "You played rare champions in at least half your events.",
  Gatekeeper:
    "You won at least 65% of your matches against popular champions.",
  Champion: "You won a tournament.",
  "Rising Star":
    "Your win rate rose by at least 20 percentage points in the second half of your season.",
  Specialist: "You won at least 70% of your matches with one champion.",
  "Hot Hand": "You won five or more matches in a row.",
  Traveler: "You played in events hosted by at least three countries.",
  Loyalist: "You played the same champion in at least 80% of your events.",
  Brewer: "You played at least five different champions.",
  Grinder: "You were in the top 10% for events played.",
  Rookie: "This was your first recorded season.",
  Contender: "You came back for another season.",
};
const badgeDetails: Record<string, string> = {
  "Off-Meta Menace": "Each rare champion made up less than 1% of picks. You played them in at least three events.",
  Gatekeeper: "You faced popular champions at least 10 times. They each made up at least 5% of picks.",
  Specialist: "You played at least 15 matches with that champion.",
  Grinder: "You played at least 10 events.",
};
function Counter({ title }: { title: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const target = parseInt(title, 10);
    if (!target || matchMedia("(prefers-reduced-motion: reduce)").matches)
      return;
    const start = performance.now();
    let frame = 0;
    function draw(time: number) {
      const progress = Math.min(1, Math.max(0, (time - start) / 650));
      if (ref.current)
        ref.current.textContent = title.replace(
          /^\d+/,
          String(Math.round(target * (1 - (1 - progress) ** 3))),
        );
      if (progress < 1) frame = requestAnimationFrame(draw);
    }
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [title]);
  return (
    <>
      <span aria-hidden ref={ref}>
        {title}
      </span>
      <span className="sr-only">{title}</span>
    </>
  );
}
function Story({
  welcome,
  judgeOnly,
  portrait,
  artwork,
  year,
  id,
  name,
  r,
}: {
  year: string;
  id: string;
  name: string;
  r: Recap;
  welcome: boolean;
  judgeOnly: boolean;
  artwork?: Directory["artwork"];
  portrait?: string;
}) {
  const [{ step, backward }, move] = useState({ step: 0, backward: false });
  const setStep = (to: number) =>
    move((prev) => ({ step: to, backward: to < prev.step }));
  const slideRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    slideRef.current?.scrollTo(0, 0);
  }, [step]);
  const [auto, setAuto] = useState(false);
  const start = useRef<number | null>(null);
  const champ = useChampionCardImages(r.champion ? [r.champion[0]] : []).get(
    r.champion?.[0] ?? "",
  );
  const catalog = useCardCatalog();
  const total = r.w + r.l + r.d;
  const slides: {
    label: string;
    title: string;
    detail: string;
    card?: typeof champ;
    featured?: string;
    profile?: number;
    picks?: string[];
    more?: string;
    comparison?: [string, string, string][];
    priority?: number;
    judgeLink?: boolean;
  }[] = [
    {
      label: "Your " + year + " in Grand Archive",
      title: name,
      detail: judgeOnly ? "Your year as a judge." : "Here’s how your year went.",
    },
  ];
  if (welcome) {
    slides.push({
      label: "Your first season · " + year,
      title: "Welcome to the game!",
      detail: judgeOnly
        ? "Thanks for helping other players find their place at the table."
        : "Your Grand Archive story started here. We’re glad you joined us.",
      featured: "Lorraine",
    });
  }
  const j = r.judging;
  if (j) {
    const days = j.days === 1 ? "one day" : j.days + " days";
    slides.push({
      label: "Your year as a judge",
      title: j.events + (j.events === 1 ? " event judged" : " events judged"),
      detail: `You supported ${j.entries.toLocaleString()} ${j.entries === 1 ? "entry" : "entries"} across ${days}.`,
      judgeLink: !judgeOnly,
    });
    slides.push({
      label: "Largest event you judged",
      title: j.largest.size + (j.largest.size === 1 ? " entry" : " entries"),
      detail: j.largest.name,
    });
    if (j.host && j.host[1] > 1) slides.push({
      label: "Your most frequent host",
      title: j.host[0],
      detail: `You judged ${j.host[1]} events for this host.`,
    });
  }
  if (judgeOnly) {
    slides.push({ label: year + " • Judge Rewind", title: name, detail: "Thank you for judging." });
  } else {
    slides.push({
      label: "You showed up",
      title: r.events + (r.events === 1 ? " event" : " events"),
      detail: r.rank && r.rank <= 25 ? "Top " + r.rank + "% for events played." : "Only solo events count.",
    });
    if (total)
      slides.push({
        label: total + (total === 1 ? " match" : " matches"),
        title: r.w + (r.w === 1 ? " win" : " wins"),
        detail: record(r) + " · " + ((100 * r.w) / total).toFixed(1) + "% won",
      });
    if (r.previous) {
      const prev = r.previous;
      const delta = r.events - prev.events;
      slides.push({
        label: prev.year + " → " + year,
        title: delta ? Math.abs(delta) + (delta > 0 ? " more" : " fewer") +
          (Math.abs(delta) === 1 ? " event" : " events") : "Same pace",
        detail: "Here’s how you did each year.",
        comparison: [
          ["Season", prev.year, year],
          ["Events", String(prev.events), String(r.events)],
          ["Wins", String(prev.w), String(r.w)],
          ["Win rate", rate(prev), rate(r)],
        ],
      });
    }
    if (r.champion)
      slides.push({
        label: "Most played champion",
        title: r.champion[0],
        detail: r.events === 1 ? "Your pick for the season." :
          "You played this champion in " + r.champion[1] + " of your " + r.events + " events.",
        card: champ,
        featured: r.champion[0],
      });

    const highlights: typeof slides = [];
    if (r.element && r.element[1] >= 2)
      highlights.push({
        label: "Your leading element",
        priority: 3 * r.element[1] / r.events,
        title: r.element[0],
        featured: "Spirit of " + r.element[0][0] + r.element[0].slice(1).toLowerCase(),
        detail: "You played this element in " + r.element[1] + " events.",
      });
    if (r.best && (r.best.place <= 8 || r.best.place <= r.best.size / 4))
      highlights.push({
        label: "Your best finish",
        priority: r.best.place === 1 ? 10 : 4,
        title: "#" + r.best.place + " of " + r.best.size,
        detail: r.best.name,
      });
    if (r.rival)
      slides.push({
        label: "Your familiar rival",
        title: r.rival.name + ", Rivaled Stallion",
        card: catalog.find(c => c.name === "Red Hare, Unrivaled Stallion"),
        detail: r.rival.n + " meetings · " + record(r.rival),
      });
    if (r.streak >= (total >= 20 ? 4 : 2))
      highlights.push({
        label: "Your longest winning streak",
        priority: Math.min(9, r.streak),
        title: r.streak + " straight",
        detail: "You won these matches in a row.",
      });
    highlights.sort((a,b) => (b.priority ?? 0) - (a.priority ?? 0));
    slides.push(...highlights.slice(0, r.events < 4 ? 1 : 2));

    const cards: typeof slides = [];
    const rare = r.rare;
    const same = rare?.name === r.signature?.[0];
    if (r.signature && !same && r.signature[1] >= 2)
      cards.push({
        label: "Your signature card",
        title: r.signature[0],
        detail: `You played it in ${r.signature[1]} of your ${r.lists} public main decks. We skip staples.`,
        card: catalog.find(c => c.name === r.signature?.[0]),
        featured: r.signature[0],
      });
    if (rare) {
      const pct = 100 * rare.decks / rare.lists;
      cards.push({
        label: same ? "Signature & rarest picks" : "Your rarest picks",
        title: rare.name,
        featured: rare.name,
        picks: [rare.name, ...(r.unusual ?? [])],
        detail: `${pct < 0.01 ? "Less than 0.01%" : "Only " + Number(pct.toFixed(2)) + "%"} of public main decks used this card.`,
        more: `You played it in ${rare.count} of your ${r.lists} decks. Overall, ${rare.decks.toLocaleString()} of ${rare.lists.toLocaleString()} decks used it in ${year}.` +
          (r.unusual?.length ? " The other cards tied for rarest or appeared in under 1% of decks." : ""),
      });
    }
    const battles: typeof slides = (r.matchups ?? []).map((m,i) => ({
      label: i ? "Toughest matchup" : "Best matchup",
      title: m.name,
      featured: m.name,
      card: i === 0 ? catalog.find(c => c.name === "Bring Down the Mighty") : undefined,
      detail: record(m) + " · " + rate(m) + " won.",
      more: "Only champions you faced at least three times count.",
    }));
    if ((r.roster?.length ?? 0) >= 5 || r.badges.includes("Off-Meta Menace") || !battles.length)
      slides.push(...cards, ...battles);
    else slides.push(...battles, ...cards);

    if (r.twin && r.champion) {
      const t = r.twin;
      slides.push({
        label: "Who was your twinsicle?",
        card: catalog.find(c => c.name === "Twinsicle"),
        title: t.name,
        profile: t.id,
        detail: `${t.similarity}% match · You both played ${r.champion[0]} most.` +
          (t.meetings ? " Your record against them was " + record(t.meetings) + "." : " You didn’t face each other in any recorded match."),
        more: "We compared your champions, events played, favorite element and win rate." +
          (t.shared > 1 ? ` You shared ${t.shared} champions, including ${t.champions.join(", ")}.` : "") +
          (t.signature ? ` You both played ${t.signature}.` : ""),
        comparison: [
          ["Season", "You", "Twin"],
          ["Events", String(r.events), String(t.events)],
          ["Wins", String(r.w), String(t.w)],
          ["Win rate", rate(r), rate(t)],
        ],
      });
    }
    slides.push(
      {
        label: "Your player personality",
        title: "The " + r.badges[0],
        detail: descriptions[r.badges[0]],
        more: badgeDetails[r.badges[0]],
      },
      { label: year + " • Rewind", title: name, detail: "The " + r.badges[0] },
    );
  }
  const last = slides.length - 1;
  const final = step === last;
  const slide = slides[step];
  useEffect(() => {
    function keys(e: KeyboardEvent) {
      if (
        e.target instanceof HTMLSelectElement ||
        e.altKey ||
        e.metaKey ||
        e.ctrlKey
      )
        return;
      if (e.key === "Escape") {
        document.querySelector<HTMLAnchorElement>(".rw-exit")?.click();
        return;
      }
      if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
        e.preventDefault();
        const delta = e.key === "ArrowRight" ? 1 : -1;
        move((prev) => ({
          step: Math.max(0, Math.min(last, prev.step + delta)),
          backward: delta < 0,
        }));
      }
    }
    window.addEventListener("keydown", keys);
    return () => window.removeEventListener("keydown", keys);
  }, [last]);
  const duration = slide.comparison ? 11000 : 6500;
  useEffect(() => {
    if (!auto || final) return;
    const timer = setTimeout(() => setStep(step + 1), duration);
    return () => clearTimeout(timer);
  }, [step, auto, final, duration]);
  return (
    <div
      className="rw-story"
      data-element={r.element?.[0]}
      data-theme={step % 4}
      data-back={backward}
      data-final={final}
    >
      <StoryArt
        key={step}
        step={step}
        roster={r.roster ?? (r.champion ? [r.champion[0]] : [])}
        artwork={artwork}
        featured={slide.featured}
        seed={Number(id) + Number(year)}
      />
      <div className="rw-track">
        {slides.map((s, i) => (
          <i key={s.label} style={{ opacity: i <= step ? 1 : 0.23 }} />
        ))}
      </div>
      <div className="rw-row">
        <Link className="rw-exit" to={"/rewind/" + year}>
          ← Search
        </Link>
        <span>
          {step + 1} / {slides.length}
        </span>
        {!final && (
          <Button onClick={() => setAuto(!auto)}>
            {auto ? "Pause" : "Autoplay"}
          </Button>
        )}
      </div>
      <div
        className="rw-slide"
        ref={slideRef}
        aria-live="polite"
        onTouchStart={(e) => (start.current = e.touches[0].clientX)}
        onTouchEnd={(e) => {
          const dx = e.changedTouches[0].clientX - (start.current ?? 0);
          if (Math.abs(dx) > 55)
            setStep(Math.max(0, Math.min(last, step - Math.sign(dx))));
        }}
      >
        <div className="rw-content" key={step}>
          <div className="rw-label">{slide.label}</div>
          {slide.picks && (
            <div className="rw-picks" aria-label="Rare cards" role="group"
              onTouchStart={e => { e.stopPropagation(); setAuto(false); }}
              onTouchEnd={e => e.stopPropagation()}
              onFocus={() => setAuto(false)}
              onScroll={() => setAuto(false)}>
              {slide.picks.map(pick => {
                const card = catalog.find(c => c.name === pick);
                return card ? (
                  <Link key={pick} to={"/cards/" + card.slug}>
                    <CardArtTile card={card} name={pick} loading="lazy" />
                    <span>{pick}</span>
                  </Link>
                ) : <span key={pick}>{pick}</span>;
              })}
            </div>
          )}
          {slide.card && slide.card !== champ && (
            <Link className="rw-card" aria-label={slide.card.name} to={"/cards/" + slide.card.slug}>
              <CardArtTile card={slide.card} name={slide.card.name} />
            </Link>
          )}
          <h1 data-long={slide.title.length > 11}>
            {step > 0 &&
            !final &&
            /^\d+ (event|win|straight)/.test(slide.title) ? (
              <Counter title={slide.title} />
            ) : (
              slide.title
            )}
          </h1>
          <p>{slide.detail}</p>
          {slide.more && (
            <details onToggle={e => { if (e.currentTarget.open) setAuto(false); }}>
              <summary>More details</summary>
              <p>{slide.more}</p>
            </details>
          )}
          {slide.comparison && (
            <table className="rw-compare">
              <tbody>{slide.comparison.map(([label, a, b]) => (
                <tr key={label}><th scope="row">{label}</th><td>{a}</td><td>{b}</td></tr>
              ))}</tbody>
            </table>
          )}
          {slide.judgeLink && <Link to={`/rewind/${year}/${id}/judge/`}>Open Judge Rewind & share →</Link>}
          {slide.profile && <Share {...{ r, name, id, year, champ, portrait }} twin />}
          {slide.profile && (
            <Link to={"/players/" + slide.profile}>View player profile →</Link>
          )}
          {champ && slide.card === champ && (
            <Link to={"/cards/" + champ.slug}>View champion →</Link>
          )}
          {!judgeOnly && step === last - 1 && r.badges.length > 1 && (
            <strong className="mt-4">{r.badges.slice(1).join(" • ")}</strong>
          )}
          {final && <Share {...{ r, name, id, year, champ, portrait, judgeOnly }} />}
          {final && judgeOnly && r.events > 0 && <Link to={`/rewind/${year}/${id}/`}>View full year →</Link>}
        </div>
      </div>
      <div className="rw-row">
        <Button disabled={!step} onClick={() => setStep(step - 1)}>
          ← Back
        </Button>
        <Button
          className="rw-primary"
          onClick={() => setStep(final ? 0 : step + 1)}
        >
          {final ? "Watch again ↺" : "Next →"}
        </Button>
      </div>
    </div>
  );
}
