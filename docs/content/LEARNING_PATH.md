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

## Follow-up

1. Have a Grand Archive judge review the practice scenarios. Extend the beginner path into game setup, champion leveling, and a complete example turn.
2. Add more keyword examples and mixed review sessions that select previously missed rules across lessons.
3. Expand judge practice with tournament-policy scenarios reviewed against the Tournament Rules and Guidelines and the Infraction Policy Guide.
