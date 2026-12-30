import AliceSearchArtwork from "../../components/AliceSearchArtwork";
import ChampionMessage from "../../components/ChampionMessage";
import ExampleCard from "./ExampleCard";
import FirstGameWalkthrough from "./FirstGameWalkthrough";
import SecondTurnWalkthrough from "./SecondTurnWalkthrough";
import { readSecondTurn, secondTurnLength, secondTurnPath } from "./secondTurn";
import { firstGamePath, firstGameSteps, readFirstGame } from "./firstGame";
import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import PageLayout from "../../components/layout/PageLayout";
import Button from "../../components/ui/Button";
import PageHeader from "../../components/ui/PageHeader";
import Panel from "../../components/ui/Panel";
import { useDocumentTitle } from "../../lib/useDocumentTitle";
import { keywordLessons, lessons, tracks, type Lesson } from "./curriculum";
import { newAttempt, readAttempt, saveAttempt } from "./progress";

const actionLink = "inline-flex min-h-control min-w-control items-center justify-center rounded-lg px-3 py-2 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ctp-blue";
const primaryLink = `${actionLink} bg-ctp-blue text-ctp-base hover:opacity-90`;
const secondaryLink = `${actionLink} text-ctp-blue hover:bg-ctp-blue/10`;
const keywordPath = "/learn?track=keywords";

function lessonPath(lesson: Lesson) {
  return `/learn?lesson=${lesson.id}`;
}

function LessonLink({ lesson, attempt }: { lesson: Lesson; attempt?: ReturnType<typeof readAttempt> }) {
  const started = attempt && (attempt.remaining.length < lesson.questions.length || attempt.selection !== null);
  return <Link to={lessonPath(lesson)} className="flex min-h-control items-center justify-between gap-2 rounded-lg border border-ctp-surface1 px-3 py-2 text-sm hover:bg-ctp-blue/10 focus-visible:outline-2 focus-visible:outline-ctp-blue">
    <span className="font-semibold">{lesson.title}</span>
    <span className={attempt?.completed ? "text-ctp-green" : "text-ctp-subtext1"}>{attempt?.completed ? "Complete" : started ? "Resume" : "Start"}</span>
  </Link>;
}

function KeywordDirectory() {
  const [query, setQuery] = useState("");
  const search = query.trim().toLowerCase();
  const visible = keywordLessons.filter(lesson => lesson.title.toLowerCase().includes(search));
  return <>
    <PageHeader title="Keywords" actions={<Link to="/learn" className={secondaryLink}>Learning path</Link>} />
    <Panel className="space-y-4">
      <div>
        <label htmlFor="keyword-search" className="block text-sm font-semibold">Search keywords</label>
        <AliceSearchArtwork reserveSpace className="max-w-md"><input id="keyword-search" type="search" value={query} onChange={event => setQuery(event.target.value)}
          className="min-h-control rounded-lg border border-ctp-surface2 bg-ctp-base px-3 text-base focus-visible:outline-2 focus-visible:outline-ctp-blue" /></AliceSearchArtwork>
      </div>
      <p role="status" className="text-sm text-ctp-subtext1">{visible.length ? `${visible.length} of ${keywordLessons.length} keywords` : "No keywords match your search."}</p>
      <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {visible.map(lesson => <li key={lesson.id}><LessonLink lesson={lesson} attempt={readAttempt(lesson)} /></li>)}
      </ul>
    </Panel>
  </>;
}

function LessonMap({ unavailable }: { unavailable: boolean }) {
  const walkthrough = readFirstGame();
  const secondTurn = readSecondTurn();
  const progress = new Map(lessons.map(lesson => [lesson.id, readAttempt(lesson)]));
  const completeCount = [...progress.values()].filter(attempt => attempt.completed).length;
  const next = lessons.find(lesson => !progress.get(lesson.id)?.completed);
  return <>
    <PageHeader title="Learn Grand Archive" description="Short lessons and rules practice, one question at a time." />
    {unavailable && <p role="status" className="mb-4 text-sm text-ctp-yellow">That lesson is unavailable. Choose one from the learning path.</p>}
    <Panel tone="info" className="mb-4 flex flex-wrap items-center justify-between gap-3">
      <div>
        <h2 className="text-xl font-bold">Your first game</h2>
        <p className="mt-1 text-sm text-ctp-subtext1">Set up, play an ally, and make your first attack.</p>
      </div>
      <Link to={firstGamePath} className={primaryLink}>{walkthrough.step === firstGameSteps.length ? "Review walkthrough" : walkthrough.step ? "Resume walkthrough" : "Start walkthrough"}</Link>
    </Panel>
    <Panel className="mb-4 flex flex-wrap items-center justify-between gap-3">
      <div>
        <h2 className="text-xl font-bold">Your second turn</h2>
        <p className="mt-1 text-sm text-ctp-subtext1">Level up your champion and recollect memory.</p>
      </div>
      <Link to={secondTurnPath} className={secondaryLink}>{secondTurn.step === secondTurnLength ? "Review second turn" : secondTurn.step ? "Resume second turn" : "Start second turn"}</Link>
    </Panel>
    <Panel className="mb-6 flex flex-wrap items-center justify-between gap-3">
      <div className="min-w-0 flex-1 basis-44">
        <p className="mb-1 text-sm font-semibold">{completeCount} of {lessons.length} lessons complete</p>
        <progress aria-label="Learning path completion" value={completeCount} max={lessons.length} className="block h-2 w-full accent-ctp-blue" />
      </div>
      {next && <Link to={lessonPath(next)} className={primaryLink}>{completeCount ? "Continue learning" : "Start learning"}</Link>}
    </Panel>
    <div className="grid gap-4 md:grid-cols-3">
      {tracks.map(track => {
        const isKeywords = track === tracks[0];
        const fullTrack = isKeywords ? keywordLessons : track.lessons;
        const done = fullTrack.filter(lesson => progress.get(lesson.id)?.completed).length;
        return <Panel key={track.title} className="min-w-0">
          <h2 className="text-xl font-bold">{track.title}</h2>
          <p className="mt-1 text-sm text-ctp-subtext1">{track.description}</p>
          <p className="mt-3 text-sm font-semibold text-ctp-blue">{done}/{fullTrack.length} complete</p>
          <ol className="mt-3 grid gap-2">
            {track.lessons.map(lesson => <li key={lesson.id}><LessonLink lesson={lesson} attempt={progress.get(lesson.id)} /></li>)}
          </ol>
          {isKeywords && <Link to={keywordPath} className={`${secondaryLink} mt-2`}>Browse all keywords</Link>}
        </Panel>;
      })}
    </div>
  </>;
}

function LessonPractice({ lesson }: { lesson: Lesson }) {
  const [attempt, setAttempt] = useState(() => readAttempt(lesson));
  const [saveFailed, setSaveFailed] = useState(false);
  const questionHeading = useRef<HTMLHeadingElement>(null);
  const feedback = useRef<HTMLHeadingElement>(null);
  const [current, ...otherQuestions] = attempt.remaining;
  const question = lesson.questions[current];
  const correct = question && question.correct === attempt.selection;
  const cleared = lesson.questions.length - attempt.remaining.length;

  useEffect(() => {
    (attempt.checked ? feedback : questionHeading).current?.focus();
  }, [attempt.checked, current]);

  function update(next: typeof attempt) {
    setAttempt(next);
    setSaveFailed(!saveAttempt(lesson, next));
  }

  function continueLesson() {
    const remaining = correct ? otherQuestions : [...otherQuestions, current];
    update({ remaining, selection: null, checked: false, completed: attempt.completed || remaining.length === 0 });
  }

  const next = !question && lessons.find(item => item.id !== lesson.id && !readAttempt(item).completed);
  const isKeyword = keywordLessons.includes(lesson);
  return <>
    <PageHeader title={lesson.title} actions={<>
      {isKeyword && <Link to={keywordPath} className={secondaryLink}>All keywords</Link>}
      <Link to="/learn" className={secondaryLink}>Learning path</Link>
    </>} />
    {saveFailed && <p role="status" className="mb-3 text-sm text-ctp-yellow">Progress couldn’t be saved to this browser.</p>}
    {!question ? <Panel tone="success" className="space-y-4">
      <h2 ref={questionHeading} tabIndex={-1} className="text-2xl font-bold">Lesson complete</h2>
      <p>{lesson.questions.length === 1 ? "You answered correctly." : `You answered all ${lesson.questions.length} questions correctly.`}</p>
      <div className="flex flex-wrap gap-2">
        <Link to={next ? lessonPath(next) : "/learn"} className={primaryLink}>{next ? "Next lesson" : "Finish learning path"}</Link>
        <Button onClick={() => update(newAttempt(lesson, true))}>Practice again</Button>
      </div>
    </Panel> : <Panel className="space-y-4">
      <div>
        <p className="mb-1 text-sm font-semibold">{cleared} of {lesson.questions.length} correct</p>
        <progress aria-label="Lesson progress" max={lesson.questions.length} value={cleared} className="block h-2 w-full accent-ctp-blue" />
      </div>
      {(lesson.card || lesson.teaching) && <div className="flex flex-wrap items-start gap-4">
        {lesson.card && <div className="w-28 shrink-0"><ExampleCard name={lesson.card} /></div>}
        {lesson.teaching && <p className="min-w-0 flex-1 basis-40 text-sm leading-6 text-ctp-subtext1">{lesson.teaching}</p>}
      </div>}
      <form className="space-y-4" onSubmit={event => {
        event.preventDefault();
        if (!attempt.checked && attempt.selection !== null) update({ ...attempt, checked: true });
      }}>
        <h2 id="practice-question" tabIndex={-1} ref={questionHeading} className="text-lg font-semibold">{question.prompt}</h2>
        <fieldset aria-labelledby="practice-question" disabled={attempt.checked} className="grid min-w-0 gap-2">
          {question.choices.map((choice, index) => <label key={choice} className="flex min-h-control items-center gap-3 rounded-lg border border-ctp-surface1 px-3 py-2 text-sm has-checked:border-ctp-blue has-checked:bg-ctp-blue/10 has-focus-visible:outline-2 has-focus-visible:outline-ctp-blue">
            <input type="radio" className="size-4 shrink-0 accent-ctp-blue" name="answer" checked={attempt.selection === index} onChange={() => update({ ...attempt, selection: index })} />
            {choice}
          </label>)}
        </fieldset>
        {attempt.checked ? <Panel tone={correct ? "success" : "warning"} className="space-y-2">
          <h3 ref={feedback} tabIndex={-1} className="font-bold">{correct ? "Correct" : "Try this one again"}</h3>
          <ChampionMessage speaker="Rai">{question.explanation}</ChampionMessage>
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" onClick={continueLesson}>Continue</Button>
            <a className={secondaryLink} href={lesson.source} target="_blank" rel="noreferrer">{lesson.source.startsWith("https://index.gatcg.com/") ? "Official card text (new tab)" : "Official rules (new tab)"}</a>
          </div>
        </Panel> : <Button type="submit" variant="primary" disabled={attempt.selection === null}>Check answer</Button>}
      </form>
    </Panel>}
  </>;
}

export default function LearnPage() {
  const [params] = useSearchParams();
  const requested = params.get("lesson");
  const lesson = lessons.find(item => item.id === requested);
  const walkthrough = params.get("walkthrough");
  const firstGame = walkthrough === "first-game";
  const secondTurn = walkthrough === "second-turn";
  const keywords = requested === null && params.get("track") === "keywords";
  useDocumentTitle(firstGame ? "Your first game · Learn" : secondTurn ? "Your second turn · Learn" : lesson ? `${lesson.title} · Learn` : keywords ? "Keywords · Learn" : "Learn Grand Archive");
  return <PageLayout width={firstGame || secondTurn || lesson ? "narrow" : "wide"}>
    {firstGame ? <FirstGameWalkthrough /> : secondTurn ? <SecondTurnWalkthrough /> : lesson ? <LessonPractice key={lesson.id} lesson={lesson} /> : keywords ? <KeywordDirectory /> : <LessonMap unavailable={requested !== null} />}
  </PageLayout>;
}
