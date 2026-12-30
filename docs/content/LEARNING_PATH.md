# Grand Archive learning path

The Learn page offers a suggested sequence and lets players open any lesson directly. Each lesson starts with a short rule and a card example where relevant. Judge scenarios ask for a ruling before revealing the explanation. Questions return after a missed answer and a lesson is complete when the learner has answered each question correctly.

## Initial curriculum

| Track | Lessons |
| --- | --- |
| Keywords | Intercept, Vigor, Floating Memory |
| How to play | Reserve and memory, turn order, attack and retaliation |
| Judge practice | Opportunity and the stack, cost payment, Taunt and attack targets |

Lessons and their official references are authored in `app/src/features/learn/curriculum.ts`. Verify named examples against the card catalog, use self-contained legal scenarios, and give each answer an explanation that states the controlling rule. Keep lesson IDs stable across copy edits. If a lesson changes its question order or grading, migrate its saved progress or assign it a new ID.

Progress and in-flight answers are stored per browser. Lessons can be replayed without losing their completion mark.

## First-game walkthrough

The scripted two-player Standard practice game seats the learner second. It covers main-deck preparation, revealing the Spirits, opening hands, the first-turn phase exceptions, paying a reserve cost, passing Opportunity, declaring an attack, retaliation, damage counters, and ending the turn. The walkthrough saves its current step and selected reserve card in browser storage. Keep step order stable within a storage version.

The scenario follows the [starting procedure](https://rules.gatcg.com/general-rules/general-rules-starting-the-game), [turn order](https://rules.gatcg.com/game-mechanics/game-mechanics-turn-order), and [combat rules](https://rules.gatcg.com/game-mechanics/game-mechanics-turn-order/turn-order-combat-phase).

## Second-turn walkthrough

The follow-up starts from the first walkthrough’s reserve choice or a default practice board when opened directly. The learner plays Aenean Ward during the opponent’s turn to reserve a second card. Their next turn covers Wake Up, materializing Jin with a random one-card memory payment, returning the remaining memory in Recollection, and drawing before Main. The saved attempt includes the banished card so resuming does not repeat the random payment.

See the official [Materialize Phase](https://rules.gatcg.com/game-mechanics/game-mechanics-turn-order/turn-order-materialize-phase), [Champion rules](https://rules.gatcg.com/general-rules/general-rules-card-types/card-types-champion), and [Recollection Phase](https://rules.gatcg.com/game-mechanics/game-mechanics-turn-order/turn-order-recollection-phase).

## Rules review

Both walkthroughs and all six judge-practice questions were checked against the official Comprehensive Rules v1.1.1 and the Grand Archive Card Index. The review clarified the scripted timing and scenario assumptions. Walkthrough step order and quiz answer keys stayed the same.

| Review area | References |
| --- | --- |
| First game | [Starting the game](https://rules.gatcg.com/general-rules/general-rules-starting-the-game), [attacking](https://rules.gatcg.com/game-mechanics/game-mechanics-turn-order/turn-order-combat-phase/combat-phase-attacking-and-the-combat-phase), [Delivery Droid](https://index.gatcg.com/card/delivery-droid) |
| Second turn | [Wake Up](https://rules.gatcg.com/game-mechanics/game-mechanics-turn-order/turn-order-wake-up-phase), [materialization](https://rules.gatcg.com/game-mechanics/game-mechanics-playing-cards/playing-cards-card-materialization), [Recollection](https://rules.gatcg.com/game-mechanics/game-mechanics-turn-order/turn-order-recollection-phase), [Aenean Ward](https://index.gatcg.com/card/aenean-ward) |
| Judge practice | [Timing and special play permissions](https://rules.gatcg.com/game-mechanics/game-mechanics-timing-and-permissions), [reserve and memory costs](https://rules.gatcg.com/game-mechanics/game-mechanics-playing-cards/playing-cards-costs-and-memory), [Floating Memory](https://rules.gatcg.com/glossary/keywords-and-abilities#floating-memory), [Taunt](https://rules.gatcg.com/glossary/keywords-and-abilities#taunt) |

## Follow-up

1. Have a Grand Archive judge review the practice scenarios and both walkthroughs.
2. Add more keyword examples and mixed review sessions that select previously missed rules across lessons.
3. Expand judge practice with tournament-policy scenarios reviewed against the Tournament Rules and Guidelines and the Infraction Policy Guide.
