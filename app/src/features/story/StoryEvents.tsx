import { Link } from "react-router-dom";
import { storyArcs } from "./arcs";

type StoryEvent = { title: string; chapter: string };
type StoryBeat = { label?: string; timingUnspecified?: boolean; events: StoryEvent[] };

const chronology: Record<string, StoryBeat[]> = {
  homeworld: [
    { events: [{ title: "Aether leaks from neighboring universes and gathers into Homeworld.", chapter: "the-homeworld" }] },
    { events: [{ title: "The Architect is believed to have discovered Homeworld and built the Grand Archive there.", chapter: "the-homeworld" }] },
  ],
  cambria: [
    { events: [{ title: "A mage wins over Aesa’s nobles with promises of wealth and influence. They raise armies against House Pendragon.", chapter: "dawn-of-ashes" }] },
    { events: [{ title: "Triskit briefs the team on Cambria’s decaying relic.", chapter: "zander-i-a-new-mission" }] },
    { label: "One deployment, four arrivals", events: [
      { title: "Lorraine wakes alone and finds a slaughtered village. Captain Damian offers to take her to Camelot.", chapter: "lorraine-i-welcome-to-camelot" },
      { title: "Silvie tumbles through the teleporter. In Avalon, Nimue sends her to explore beyond the lake with Wolfie and Hopper.", chapter: "silvie-i-an-accidental-tumble" },
      { title: "Rai lands in a summoning circle at Varuck and draws on the local fire leyline. The ritualists mistake him for the being they summoned.", chapter: "rai-i-a-fiery-welcome" },
      { title: "Zander follows clues through burned settlements, then wakes up bound. His captors tell him about a mage and an assassin who came before him.", chapter: "zander-i-a-new-mission" },
    ] },
    { label: "Later in Cambria", timingUnspecified: true, events: [
      { title: "Duke Cornwall besieges Camelot. After Damian collapses, Lorraine volunteers to seek the Majestic Spirit and face its three trials.", chapter: "lorraine-ii-a-call-to-arms" },
      { title: "Silvie’s companions put out a forest fire and drive off the soldiers who set it. Vertus takes her to a shrine, where Gaia speaks to her.", chapter: "silvie-ii-a-fiery-fable" },
    ] },
  ],
  azoth: [
    { events: [{ title: "Diana turns down Claude’s weapon before the Resistance comes under attack.", chapter: "diana-i-creeping-torment" }] },
    { events: [{ title: "The Resistance learns that Rose, an automaton modeled on Dahlia’s mother, is at the heart of Claude’s work. With Claude held at the factory, the team moves to free them both.", chapter: "diana-ii-umbral-tithe" }] },
    { label: "During the same rescue", events: [
      { title: "Arisanna goes looking for Claude.", chapter: "diana-ii-umbral-tithe" },
      { title: "Diana secures the route and encounters Tonoris.", chapter: "diana-ii-umbral-tithe" },
    ] },
    { events: [{ title: "Diana shoots Vanitas as he holds Claude. Tonoris pulls Claude to safety and Rose breaks free of her time suspension.", chapter: "diana-iii-anathemas-end" }] },
    { events: [{ title: "Claude intercepts a strike meant for Rose and dies. Rose shields her family while Arisanna draws Vanitas’s winds into the Prima Materia.", chapter: "diana-iii-anathemas-end" }] },
    { events: [{ title: "Rose and Dahlia visit Claude’s grave. Diana leaves the Gloamspire Lance with the Resistance.", chapter: "diana-iii-anathemas-end" }] },
  ],
  sanguo: [
    { events: [{ title: "A vacant throne divides Sanguo.", chapter: "mortal-ambition-sanguo" }] },
    { events: [{ title: "Kongming reaches the Zhidian Sect hoping to prove herself on a new mission. Guo Jia joins her there.", chapter: "kongming-i-ignite-fate" }] },
    { label: "While the sisters study at the Zhidian Sect", events: [
      { title: "Master Sima Hui trains both sisters in hopes that one can summon the Shenju.", chapter: "kongming-i-ignite-fate" },
      { title: "Zuo Ci teaches Kongming to read the wind and warns her that waking the Shenju will bring ruin. He gives her a magical feather fan.", chapter: "kongming-i-ignite-fate" },
    ] },
    { events: [{ title: "Guo Jia confronts Kongming, who leaves with her new teacher.", chapter: "kongming-i-ignite-fate" }] },
  ],
  underland: [
    { events: [{ title: "Alice vanishes, and Ciel finds his own way into Underland.", chapter: "ciel-i-down-the-rabbit-hole" }] },
    { events: [{ title: "Diana and Ciel search Wonderland together.", chapter: "ciel-i-down-the-rabbit-hole" }] },
    { events: [{ title: "A carpenter offers to take Diana and Ciel to Alice in exchange for their labor.", chapter: "ciel-i-down-the-rabbit-hole" }] },
    { events: [{ title: "The search for the Vorpal Sword offers a way to destroy the Looking Glass.", chapter: "phantom-monarchs-product-information" }] },
  ],
  "radiant-origins": [
    { events: [{ title: "The Champions return to Homeworld as Pantheon approaches.", chapter: "radiant-origins-product-information" }] },
    { label: "During the Homeworld celebrations", events: [
      { title: "Champions share stories and receive gifts ahead of Pantheon.", chapter: "radiant-origins-product-information" },
      { title: "Enoch tells Beatrice what happened to Merlin and Ganieda in Underland. Zuo Ci brings her a scroll from Sanguo.", chapter: "interlude-otherworldly-possessions" },
    ] },
    { events: [{ title: "Beatrice tests the scroll’s exia energy on a patient with Aenean Disorder.", chapter: "interlude-otherworldly-possessions" }] },
  ],
  asphodel: [
    { events: [{ title: "Harmonia recalls fleeing her doomed home with a World Seed. Asphodel welcomes her, and its people’s devotion raises her to godhood.", chapter: "interlude-aiss-yustera" }] },
    { events: [{ title: "Dante loses control of his exia magic and kills members of the Prodigals. Virgil covers up the incident.", chapter: "dante-i-crimson-vein" }] },
    { events: [{ title: "Virgil brings Dante an offer from Beatrice’s institute.", chapter: "dante-i-crimson-vein" }] },
    { events: [{ title: "Dante begins treatment for Aenean Disorder. He and Virgil visit a family in District 01, but Augustine’s grandfather refuses the institute’s offer to examine her.", chapter: "dante-ii-epicurean-institute" }] },
    { events: [{ title: "A stranger in District 02 brings up the District 05 cleanup. Virgil calms Dante long enough to get him out of the bar.", chapter: "dante-ii-epicurean-institute" }] },
    { events: [{ title: "On her first mission, Casella’s singing sends crowds into a frenzy. Her father’s friend confines her to a hotel room in Dis.", chapter: "casella-the-weight-of-looking-up" }] },
    { events: [{ title: "Forese covers Casella’s set while Lorraine helps her out of the hotel. Casella goes back onstage to sing for herself.", chapter: "casella-the-weight-of-looking-up" }] },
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
              {chronology[world.id].map(({ label, timingUnspecified, events }) => (
                <li key={events[0].title} className="relative before:absolute before:-start-[1.375rem] before:top-5 before:size-2.5 before:rounded-full before:bg-ctp-lavender">
                  {label && <h4 className="mb-2 text-sm font-semibold text-ctp-lavender">{timingUnspecified ? "Timing unspecified" : "In parallel"} · {label}</h4>}
                  <ul aria-label={timingUnspecified ? "Separate story threads" : label ? "Parallel events" : undefined} role="list" className={label ? "grid gap-2 rounded-[1.5rem] bg-ctp-lavender/10 p-2 sm:grid-cols-2" : undefined}>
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
