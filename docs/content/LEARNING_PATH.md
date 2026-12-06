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

## Follow-up

1. Have a Grand Archive judge review the practice scenarios. Add a follow-up turn that practices materializing a level 1 champion and recollecting memory.
2. Add more keyword examples and mixed review sessions that select previously missed rules across lessons.
3. Expand judge practice with tournament-policy scenarios reviewed against the Tournament Rules and Guidelines and the Infraction Policy Guide.
