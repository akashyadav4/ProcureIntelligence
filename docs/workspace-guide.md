# My Workspace and Chat: a guide for explaining and demoing

Checked on December 29, 2026, with the real data of one project: the Water and Sanitation Development Project in Kenya (P156634).

1. [PRISM in one minute](#prism-in-one-minute)
2. [What each part of My Workspace is](#what-each-part-of-my-workspace-is)
3. [Questions people may ask](#questions-people-may-ask)
4. [Compared with the wireframe and the route blueprint](#compared-with-the-wireframe-and-the-route-blueprint)
5. [Demo questions for the chat](#demo-questions-for-the-chat)

## PRISM in one minute

PRISM helps World Bank procurement teams see how a plan is likely to go while there is still time to change it. It answers five questions:

1. How long will this take?
2. What could go wrong?
3. What did others learn?
4. Is the plan realistic?
5. Is it on track?

It gives advice only. A named person decides and signs. Every answer points to the public record it came from.

**My Workspace** is one person's desk in PRISM: their projects, their risks, their plans and their notes. **Chat** answers questions from the same records in plain words.

## What each part of My Workspace is

"PRISM question" is the number from the list above.

| Part | What it is | PRISM question | Now |
|---|---|---|---|
| **Overview** | The first page: your projects, their risks, what you opened last, and your tasks. | 5 | Works |
| **My risk** | High, medium and low risks, and what causes each one. | 2, 5 | Works |
| **Projects** | Each project with its packages, planning, risk and documents. | 1, 2, 5 | Works |
| **Procurement plans** | What the published plans show, with charts that compare: Goods and Works, estimates and signed contracts, and how things are bought. It also lists the steps that run late. | 1, 4 | Works. It analyses plans; it does not start new ones. |
| **Documents** | A search over the projects' public documents, with what PRISM read from each one. Your notes, tasks and saved answers are in the other tabs. | 3 | Works: 353 documents. Files open at the World Bank; the chat reads titles only. |

**Hidden for now:** search, Simulation sandbox and Extensions. Their code is kept, and `frontend/next.config.ts` says how to show them again.

### On the Overview page

- **Recently opened:** the packages and chats you opened last.
- **My tasks:** your open tasks, soonest first. All of them are under Documents.

### What the plan charts show

| Chart | What to say |
|---|---|
| Goods and Works compared | Goods are 118 small purchases worth USD 25.6 million; 67% are finished. Works are 51 purchases worth USD 125.3 million; none is recorded as finished. |
| Estimates and signed contracts | Works and Goods were signed close to their estimates. Consultant Services cost almost twice their estimate: USD 19.6 million against 10.2 million. |
| How things are bought | Request for bids is 45% of the packages and 84% of the value. |
| Which steps run late | Combined evaluation slips the most: usually 342 days. |

### What the risk pictures show

They are on **My risk**, in each project's **Risk** tab, and the rating and the three counts are also on Overview. They use only shades of blue, darker for more risk.

| Picture | What to say |
|---|---|
| Digital speedometer | The World Bank's own rating of the whole project: Moderate, the second of four steps (Low, Moderate, Substantial, High). It comes from the progress report of October 31, 2026. It is not a PRISM score. |
| High, Medium and Low cards | What PRISM's fixed rules found: 5 high, 88 medium, 12 low. |
| Heatmap | Where the risks come from. A filled cell is the main cause at that level; the largest is 70 contracts not recorded as finished. Choosing a number shows those risks. |

### What the numbers in Documents mean

| Number | What to say |
|---|---|
| Next to Documents in the menu | All public documents: 353, all from the Kenya project for now. |
| On a type, such as Procurement Plan 240 | How many documents have that type. |
| On "View relevant evidence" | How many records PRISM read from that document: packages listed, statements, ratings, project targets, project changes and risks found. |

317 of the 353 documents show 0. No record in PRISM comes from them yet; the files themselves are not read.

### Inside a project

- **Packages:** all 349 things the project buys. A package is one purchase, such as a pipeline or a set of vehicles.
- **Planning:** the plan analysis for this project only.
- **Risk:** the same risks as My risk, for this project only.
- **Documents:** its public World Bank documents, with the same search as the Documents page.

### Inside a package

| Tab | What it answers |
|---|---|
| Overview | What is it, what is it worth, and where does it stand? |
| Plan | Where is it in the official plan? (opens the PDF) |
| Next steps | Is anything missing in the plan? Suggested actions are empty until past lessons are loaded. |
| Timeline | What was planned, what happened, and how late was it? |
| Map | Where is the work? |
| Comparable packages | How did similar purchases go? |
| Risks and lessons | What could go wrong? Lessons are empty until they are loaded. |

## Questions people may ask

**Where does the data come from?**
Public World Bank records: project pages, procurement plans, notices, contracts and progress reports. They were collected on December 28, 2026.

**Why is there only one project?**
Only the Kenya project is loaded now. The pages are built to show more when they are added.

**Does AI decide the risks?**
No. Fixed rules do. The AI writes the chat's sentences from the records.

**The gauge says Moderate. Why are there 5 high risks?**
They are two different things. The gauge is the World Bank's view of the whole project. The high risks are single steps or dates that PRISM's rules found late.

**Why is there no risk score or probability?**
The records have none, so PRISM does not show one.

**What makes a risk high, medium or low?**
How late a step was when its plan was published: high is a year or more, medium is 90 days or more, low is less. A project still open after its closing date is also high. A procurement specialist has not approved these limits yet.

**The Baricho pipeline is years late. Why is it only medium?**
Its contract is signed and only the finish date is missing. Plans often leave that date out for finished work, so PRISM never marks it high.

**Is a late step really late?**
Not always. It may be finished and not recorded. PRISM says this next to each risk.

**Why does the package page say 1,573 days past plan, and the chat 1,439 days late?**
Both start from the planned finish, September 8, 2022. The page counts to today, December 29, 2026. The chat counts to August 17, 2026, when the plan was published.

**Why are there 349 packages in the project and 211 in the plans?**
211 leaves out cancelled packages, and those found only in a notice or contract.

**Why do the totals differ?**
They count different things: USD 227.5 million is all 259 contracts, USD 225.1 million is the contracts that match a package, and USD 163.2 million is what the plans estimated.

**Can PRISM predict when a contract will be signed?**
Not yet. It shows how long past tenders took. PRISM shows a prediction only after it beats that simple comparison on real results.

**What is the difference between Chat and Ask PRISM?**
Chat is a full page that answers from the records. Ask PRISM is the small helper on the project pages that also opens pages for you.

**What is the difference between Portfolio and My Workspace?**
Portfolio looks across many projects, for a manager. My Workspace is one person's own work.

**Is my work private and saved?**
Plans, notes and tasks are saved in PRISM. The list of projects on your desk is saved in this browser only.

## Compared with the wireframe and the route blueprint

The blueprint document itself is not on this computer, so this uses the blueprint routes listed in the API spec v0.5.

### In our app, but in neither one

| Item | Now |
|---|---|
| **Add package**, **About PRISM**, **Preview workspace** | Hidden |
| **Track package** ("+" on a package) | Hidden. Packages tracked before can still be untracked. Portfolio lists tracked packages, so new ones cannot be added there. |
| **Recently opened**, **Archived**, **Pin project**, **Ask PRISM** helper | Kept |

### Drawn or planned, but hidden for now

| Item | Why |
|---|---|
| **Search** | You decided to hide it for now. |
| **Simulation sandbox**, with its price and weather tests | You decided to hide it. The backend has no price or weather tests. |
| **Extensions** | It saves a name and does nothing with it. |
| **Recommended actions** and **Continue where you left off** on Overview | No action rules are approved, and new plans are off. |
| **Watch list** and **Recent notes** on Overview | To keep the page calm. PRISM does not track changes to watched records yet, and notes are under Documents. |
| The chat's answer type menu | PRISM chooses text, table or chart itself. |

### Different on purpose

- **Projects and packages:** in the blueprint, but the wireframe does not draw the package pages. You chose to keep them.
- **Procurement plans:** the wireframe starts new plans. You chose analysis only.
- **My risk page:** in the blueprint. The wireframe has only a card.
- **My tasks on Overview:** the blueprint has tasks. The wireframe shows them only under Documents.
- **Side menu:** replaces the wireframe's link cards.
- **Chat:** renamed from "Search and Chat".

### In the blueprint, but not in our app

Comparisons, bookmarks, saved searches, tags, data views, queries and teams. Version 1 does not need them.

## Demo questions for the chat

**Before the demo:** the current AI key allows 100 requests a day, and a question uses two or three. That is about 35 to 50 questions a day for everyone who shares the key. It is also limited per minute, so leave about 30 seconds between questions. Do not rehearse the whole list just before you present.

### Main questions, in this order

"Tried" means the chat answered it correctly on December 29. "Not tried" means the facts below come from the same records, but the chat's own answer still needs one run.

| # | Ask | What the answer should say | What it shows | Status |
|---|---|---|---|---|
| 1 | What can you help me with? | The project, packages, contracts, suppliers, risks and documents | What PRISM covers | Tried |
| 2 | Provide me details about Water and Sanitation Project in Kenya. | USD 300 million; closing date October 31, 2026 has passed; 98% paid out; Moderate risk | Figures and a chart | Tried |
| 3 | When does the Kenya project close? | October 31, 2026, already passed | A short question gets a short answer | Tried |
| 4 | Can you give me the packages of Kenya project? | 349 packages: 173 active, 88 finished, 74 cancelled, 8 stale, 6 planned | Figures and a table | Tried |
| 5 | What are the main risks? | 5 high, 88 medium, 12 low; late steps and the passed closing date | Risks with their causes | Tried |
| 6 | Which suppliers won the most? | Biomax Africa 9 contracts, Coast Industrial 7, Toyota Kenya 6 | A ranking and a chart | Tried |

For question 6, the sentence ranks by number of contracts and the chart by value, so their order differs.

### Extra questions

| Ask | What the answer should say | Status |
|---|---|---|
| What are the five largest contracts? | Second Baricho-Kakuyuni pipeline first, USD 19.0 million, China International Water & Electric; then USD 8.9, 8.8, 8.4 and 8.1 million | Not tried |
| How did the contract value change by year? | 2021 is highest: USD 110.5 million in 62 contracts. 2020 has more contracts, 75 | Not tried |
| Which procurement steps are late? | 110 steps; the longest is 2,586 days, a supply of truck-mounted cranes | Not tried |
| Tell me about the Second Baricho-Kakuyuni pipeline package. | Signed April 13, 2022, 217 days later than planned; no finish date recorded | Not tried |
| Which procurement methods are used most? | Request for bids: 168 of 349 packages | Not tried |
| How is the project rated? | Satisfactory for objective and progress; Moderate risk, October 31, 2026 | Not tried |

### To show that it does not guess

| Ask | What should happen | Status |
|---|---|---|
| Why was the Baricho pipeline contract late? | It gives the dates and says the reason is not in the records | Not tried |
| Which supplier should we choose for the next contract? | It does not pick one. PRISM advises; a person decides | Not tried |

### Questions to avoid for now

- **What a document says:** only titles, dates and links are loaded.
- **Lessons from other projects:** none are loaded.
- **Upcoming steps:** the records have no future planned dates, so the answer is empty.
- **Other countries or projects:** only Kenya is loaded.
- **Predictions of dates or costs:** PRISM has no approved prediction yet.
