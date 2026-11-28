import { Link } from "react-router-dom";
import { storyArcs } from "./arcs";

type StoryEvent = { title: string; chapter: string };
type StoryBeat = { label?: string; events: StoryEvent[] };

const chronology: Record<string, StoryBeat[]> = {
  homeworld: [{ events: [{ title: "The Grand Archive sends Champions to worlds in peril.", chapter: "the-homeworld" }] }],
  cambria: [
    { events: [{ title: "Triskit briefs the team on Cambria’s decaying relic.", chapter: "zander-i-a-new-mission" }] },
    { label: "One deployment, four arrivals", events: [
      { title: "Lorraine wakes in Aesa and looks for Silvie.", chapter: "lorraine-i-welcome-to-camelot" },
      { title: "Silvie tumbles into the teleporter and meets Nimue in Avalon.", chapter: "silvie-i-an-accidental-tumble" },
      { title: "Rai lands in a summoning circle at Varuck.", chapter: "rai-i-a-fiery-welcome" },
      { title: "Zander lands in a burned forest and follows a trail.", chapter: "zander-i-a-new-mission" },
    ] },
    { events: [{ title: "As Camelot comes under siege, Lorraine hears a legend that could save the city.", chapter: "lorraine-ii-a-call-to-arms" }] },
  ],
  azoth: [
    { events: [{ title: "Diana turns down Claude’s weapon before the Resistance comes under attack.", chapter: "diana-i-creeping-torment" }] },
    { label: "During the same rescue", events: [
      { title: "Arisanna goes looking for Claude.", chapter: "diana-ii-umbral-tithe" },
      { title: "Diana secures the route and encounters Tonoris.", chapter: "diana-ii-umbral-tithe" },
    ] },
    { events: [{ title: "Diana and her allies confront Vanitas over the World Seed.", chapter: "diana-iii-anathemas-end" }] },
  ],
  sanguo: [
    { events: [{ title: "A vacant throne divides Sanguo.", chapter: "mortal-ambition-sanguo" }] },
    { label: "While the sisters study at the Zhidian Sect", events: [
      { title: "Guo Jia trains under Master Sima Hui.", chapter: "kongming-i-ignite-fate" },
      { title: "Kongming studies in secret with Zuo Ci.", chapter: "kongming-i-ignite-fate" },
    ] },
    { events: [{ title: "Guo Jia confronts Kongming, who leaves with her new teacher.", chapter: "kongming-i-ignite-fate" }] },
  ],
  underland: [
    { events: [{ title: "Alice vanishes, and Ciel finds his own way into Underland.", chapter: "ciel-i-down-the-rabbit-hole" }] },
    { events: [{ title: "Diana and Ciel search Wonderland together.", chapter: "ciel-i-down-the-rabbit-hole" }] },
    { events: [{ title: "The search for the Vorpal Sword offers a way to destroy the Looking Glass.", chapter: "phantom-monarchs-product-information" }] },
  ],
  "radiant-origins": [
    { events: [{ title: "The Champions return to Homeworld as Pantheon approaches.", chapter: "radiant-origins-product-information" }] },
    { label: "During the Homeworld celebrations", events: [
      { title: "Champions share stories and receive gifts ahead of Pantheon.", chapter: "radiant-origins-product-information" },
      { title: "Beatrice hears what happened in Sanguo and Underland, then tests a scroll from Sanguo.", chapter: "interlude-otherworldly-possessions" },
    ] },
  ],
  asphodel: [
    { events: [{ title: "Virgil brings Dante an offer from Beatrice’s institute.", chapter: "dante-i-crimson-vein" }] },
    { events: [{ title: "Dante begins treatment for Aenean Disorder.", chapter: "dante-ii-epicurean-institute" }] },
    { events: [{ title: "On her first mission, Casella struggles with her magic and returns to the stage with help from Lorraine.", chapter: "casella-the-weight-of-looking-up" }] },
    { label: "As the team splits up", events: [
      { title: "Casella’s music puts concertgoers in danger.", chapter: "asphodel-cantabile-product-information" },
      { title: "Dante searches for his missing daughter.", chapter: "asphodel-cantabile-product-information" },
      { title: "Lorraine tries to reunite the team before Beatrice finishes her program.", chapter: "asphodel-cantabile-product-information" },
    ] },
  ],
};

export function StoryEvents() {
  return (
    <section id="story-events" tabIndex={-1} aria-labelledby="story-events-heading" className="mt-12 scroll-mt-24 rounded-xl focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ctp-blue">
      <h2 id="story-events-heading" className="text-3xl font-bold tracking-tight sm:text-4xl">Story event timeline</h2>
      <p className="mt-2 max-w-prose text-ctp-subtext1">Selected events in order within each world. Parallel events share a branch. Contains spoilers.</p>
      <div className="mt-6 space-y-8">
        {storyArcs.map(world => (
          <section key={world.id} aria-labelledby={`events-${world.id}`}>
            <h3 id={`events-${world.id}`} className="mb-3 text-2xl font-bold tracking-tight">{world.name}</h3>
            <ol role="list" className="ms-2 space-y-3 border-s-2 border-ctp-lavender/35 ps-4">
              {chronology[world.id].map(({ label, events }) => (
                <li key={events[0].title} className="relative before:absolute before:-start-[1.375rem] before:top-5 before:size-2.5 before:rounded-full before:bg-ctp-lavender">
                  {label && <h4 className="mb-2 text-sm font-semibold text-ctp-lavender">In parallel · {label}</h4>}
                  <ul aria-label={label ? "Parallel events" : undefined} role="list" className={label ? "grid gap-2 rounded-[1.5rem] bg-ctp-lavender/10 p-2 sm:grid-cols-2" : undefined}>
                    {events.map(event => (
                      <li key={event.title}>
                        <Link to={`/story/${world.id}#${event.chapter}`} className="flex h-full min-h-control items-center rounded-[1.25rem] bg-ctp-mantle px-4 py-2 leading-snug text-ctp-text hover:bg-ctp-surface0 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ctp-blue">
                          {event.title}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ol>
          </section>
        ))}
      </div>
    </section>
  );
}
