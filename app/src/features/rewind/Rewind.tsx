import { useState, useEffect, useRef } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import Button from "../../components/ui/Button";
import CardArtTile from "../../components/CardArtTile";
import { useDocumentTitle } from "../../lib/useDocumentTitle";
import { matchesPlayerSearch } from "../players/playerDirectory";
import { useChampionCardImages } from "../players/useChampionCardImages";
import { useCardCatalog } from "../cards/useCardCatalog";
import Soundtrack from "./Soundtrack";
import StoryArt, { type Banner } from "./StoryArt";
import Share from "./Share";
import "./rewind.css";

type Directory = {
  artwork?: Record<string, Banner[]>;
  names: Record<string, string>;
  years: Record<string, number[]>;
  generatedAt: string;
};
type Count = [string, number];
type Score = { w: number; l: number; d: number };
export type Recap = Score & {
  events: number;
  rank: number;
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
export default function Rewind() {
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
      ) : !valid || (id && (!found || !player)) ? (
        <div>
          <p>
            No recorded events for this {valid ? "player in " + year : "year"}.
          </p>
          <Link to={valid ? "/rewind/" + year : "/rewind"}>Search again →</Link>
        </div>
      ) : id && player ? (
        <Story
          key={year + ":" + id}
          year={year}
          id={id}
          name={data.names[id]}
          artwork={data.artwork}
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
  const [q, setQ] = useState("");
  const navigate = useNavigate();
  const query = q.trim();
  const matches = query
    ? data.years[year]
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
      <p>Relive your matches, your champions and your biggest moments.</p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (matches.length === 1)
            navigate("/rewind/" + year + "/" + matches[0]);
        }}
      >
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
              "No matching players with recorded events in " + year + "."
            ) : (
              <>
                {matches.slice(0, 4).map((id) => (
                  <Link key={id} to={"/rewind/" + year + "/" + id}>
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
            Reveal my Rewind →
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
    "At least half your events featured champions with under 1% of known picks.",
  Gatekeeper:
    "You won at least 65% of ten or more matches against popular champions.",
  Champion: "You took first place at a recorded event.",
  "Rising Star":
    "Your win percentage climbed at least 20 points between the first and second halves of your matches.",
  Specialist: "You won at least 70% of 15 or more matches with one champion.",
  "Hot Hand": "You won five or more matches in a row.",
  Traveler: "Your events spanned at least three host countries.",
  Loyalist: "You brought one champion to at least 80% of your events.",
  Brewer: "You registered at least five different champions.",
  Grinder: "You ranked in the top 10% for attendance with at least ten events.",
  Rookie: "Your first year in our tournament records.",
  Contender: "You returned to the tables for another year.",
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
  artwork?: Directory["artwork"];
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
    comparison?: [string, string, string][];
    priority?: number;
  }[] = [
    {
      label: "Your " + year + " in Grand Archive",
      title: name,
      detail: "Let’s rewind to your year at the tables.",
    },
    {
      label: "You showed up",
      title: r.events + (r.events === 1 ? " event" : " events"),
      detail:
        r.rank <= 25
          ? "Top " + r.rank + "% by event attendance."
          : "Completed individual events on record.",
    },
  ];
  if (total)
    slides.push({
      label: total + (total === 1 ? " recorded match" : " recorded matches"),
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
      detail: "Your seasons side by side.",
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
        "Registered at " + r.champion[1] + " of your " + r.events + " events.",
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
      detail: "Appeared in " + r.element[1] + " event registrations.",
    });
  if (r.best && (r.best.place <= 8 || r.best.place <= r.best.size / 4))
    highlights.push({
      label: "Your best finish",
      priority: r.best.place === 1 ? 10 : 4,
      title: "#" + r.best.place + " of " + r.best.size,
      detail: r.best.name,
    });
  if (r.rival && r.rival.name !== r.twin?.name)
    highlights.push({
      label: "Your familiar rival",
      priority: Math.min(9, r.rival.n),
      title: r.rival.name,
      detail: r.rival.n + " meetings · " + record(r.rival),
    });
  if (r.streak >= (total >= 20 ? 4 : 2))
    highlights.push({
      label: "Your longest winning streak",
      priority: Math.min(9, r.streak),
      title: r.streak + " straight",
      detail: "Consecutive wins in recorded matches.",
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
      detail: r.signature[1] + " of " + r.lists + " published main decks. Staples excluded.",
      card: catalog.find(c => c.name === r.signature?.[0]),
      featured: r.signature[0],
    });
  if (rare) {
    const pct = 100 * rare.decks / rare.lists;
    cards.push({
      label: same ? "Signature & rarest pick" : "Your rarest pick",
      title: rare.name,
      featured: rare.name,
      card: catalog.find(c => c.name === rare.name),
      detail: `In ${rare.count} of your ${r.lists} lists. Just ${rare.decks.toLocaleString()} of ${rare.lists.toLocaleString()} published main decks in ${year} (${pct < 0.01 ? "<0.01" : pct.toFixed(2)}%).` +
        (r.unusual?.length ? ` Also below 1% usage: ${r.unusual.join(" · ")}.` : ""),
    });
  }
  const battles: typeof slides = (r.matchups ?? []).map((m,i) => ({
    label: i ? "Toughest matchup" : "Best matchup",
    title: m.name,
    featured: m.name,
    detail: record(m) + " · " + rate(m) + " won. Compared champions you faced at least three times.",
  }));
  if ((r.roster?.length ?? 0) >= 5 || r.badges.includes("Off-Meta Menace") || !battles.length)
    slides.push(...cards, ...battles);
  else slides.push(...battles, ...cards);

  if (r.twin && r.champion) {
    const t = r.twin;
    slides.push({
      label: "Omnidex twin · " + t.similarity + "% match",
      title: t.name,
      profile: t.id,
      detail: "Shared champions: " + t.champions.join(", ") +
        (t.shared > t.champions.length ? " +" + (t.shared - t.champions.length) : "") +
        (t.signature ? ". Shared signature pick: " + t.signature : "") +
        (t.meetings ? ". Head to head: " + record(t.meetings) : ". No recorded meetings this season."),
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
    },
    { label: year + " • Rewind", title: name, detail: "The " + r.badges[0] },
  );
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
        <Soundtrack />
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
          {slide.card && slide.card !== champ && (
            <Link className="rw-card" to={"/cards/" + slide.card.slug}>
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
          {slide.comparison && (
            <table className="rw-compare">
              <tbody>{slide.comparison.map(([label, a, b]) => (
                <tr key={label}><th scope="row">{label}</th><td>{a}</td><td>{b}</td></tr>
              ))}</tbody>
            </table>
          )}
          {slide.profile && <Share {...{ r, name, id, year, champ }} twin />}
          {slide.profile && (
            <Link to={"/players/" + slide.profile}>View player profile →</Link>
          )}
          {champ && slide.card === champ && (
            <Link to={"/cards/" + champ.slug}>View champion →</Link>
          )}
          {step === last - 1 && r.badges.length > 1 && (
            <strong className="mt-4">{r.badges.slice(1).join(" • ")}</strong>
          )}
          {final && <Share {...{ r, name, id, year, champ }} />}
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
