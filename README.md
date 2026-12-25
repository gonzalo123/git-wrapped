# How I Built My Own Spotify Wrapped for GitHub with Amazon Bedrock and Remotion

This year I’ve won an award for my activity on GitHub.

I must admit that I’ve also developed the application that gives the award. But I left the decision to Claude.

At least, that’s what I thought.

Every December Spotify tells me which songs I’ve been listening to during the year. I wanted to do something similar with my GitHub account. Is there a project I started on a Saturday and finished on Sunday? Did I leave a project in January and come back to it in September? And what would be the equivalent of my most played song? Probably the commit message I keep writing.

So I built a small application with TypeScript. I called it Git Wrapped. It generates a video with [Remotion](https://www.remotion.dev/) and I can use Claude with Amazon Bedrock to prepare the script.

Here’s my Git Wrapped for 2026. Have a look at the second scene, about five seconds into the video.

https://github.com/user-attachments/assets/28d109dd-6f45-4e96-b093-73b107a19434

If you follow this blog, you probably remember the [playground with Claude Code](https://gonzalo123.com/2026/12/14/embedding-claude-code-in-your-own-web-application-with-the-claude-agent-sdk/) and the [payment simulator with Rust](https://gonzalo123.com/2026/12/21/does-rust-make-more-sense-when-ai-writes-the-code-a-python-developers-experiment/). What do these two applications have in common with `window-lab`?

I used the same commit subject in all three projects. It had to do with the cover of the README. If you’ve ever opened one of my repositories, you’ll have noticed that the README is normally the post I publish here.

There’s one small detail. I haven’t sent any of my commit messages to Claude.

## How can I find the same message if I don’t keep the messages?

On December 25th I took a snapshot of my public activity in 2026. I use GitHub’s GraphQL API to get the contributions by repository. Then I use the REST API to [get the individual commits](src/github/collect.ts) from the default branches. In my case I got 524 different commit SHAs.

I only need the first line of the commit message. Let’s see what happens with these two examples.

```ts
const a = classify('docs: Add README cover')
const b = classify('DOCS:  add readme cover\n\nAnother line')

console.log(a.subject === b.subject) // true
console.log(a.category)              // cover
```

In [classify](src/github/common.ts) I normalize the first line before calculating its hash.

```ts
const normalized = message
  .split(/[\r\n]/)[0]
  .normalize('NFKC')
  .toLowerCase()
  .trim()
  .replace(/\s+/gu, ' ')
```

I keep the hash of the normalized subject and a few details such as the category. For example, if the subject contains the word `readme` and I find `cover` or `portada`, the category is `cover`. I also discard merges and subjects such as `Initial commit`. Otherwise I’m afraid I already know the title of my greatest hit.

Now imagine I fork a repository. I can find the same subject in two repositories without writing it twice.

```mermaid
flowchart LR
    A["Project A · abc123"] --> S["Same subject"]
    B["Fork of A · abc123"] --> S
    C["Project C · def456"] --> S
    S -->|Count abc123 once| R["2 commits in 2 projects"]
```

That’s why I use two hashes. I [group the commits](src/analysis/index.ts) by the hash of the subject. Within each group I pick at most one commit per repository and skip the SHAs I’ve already picked.

Let’s pause the video. Here I have three different SHAs in three different repositories.

![Git Wrapped shows the same commit subject in coding-agent-playground, rust-payment-simulator and window-lab on December 10, 18 and 19.](docs/git-wrapped-repeat.jpg)

## So, what do I send to Claude?

I prepare a [catalogue](src/story/editor.ts) with the stories I can tell about my GitHub account. Here’s part of the entry for the repeated subject.

```json
{
  "id": "repeat",
  "scene": "repeated-subject",
  "metricIds": ["repeat"],
  "metrics": [{ "value": 3, "unit": "repos", "coverage": "complete" }],
  "category": "cover",
  "rank": 100
}
```

Claude can decide which scenes to use, in which order, how long they last and which one deserves an award. I also give it a few punchlines to choose from. The names of the three repositories stay on my laptop.

I ran the experiment in Spanish with Claude on Amazon Bedrock. Then I used the same snapshot to generate the English video at the beginning of this post with `--no-ai`.

<details>
<summary>Watch the original Spanish version with the storyboard by Claude</summary>

https://github.com/user-attachments/assets/cf13c444-a490-4b3b-b27c-d318cf0f9bd6

</details>

```mermaid
flowchart TD
    G[GitHub] --> S[snapshot.json]
    S --> A[TypeScript analysis]
    A --> C[Catalogue]
    C --> B[Claude on Amazon Bedrock]
    A --> L[Local editor]
    B --> V[verify]
    L --> V
    A -->|Metrics and repository names| P[makePlan]
    V -->|Validated storyboard| P
    P --> R[React and Remotion]
    R --> M[MP4]
```

This is the scene I got back from Claude.

```json
{
  "insightId": "repeat",
  "claimId": "repeat",
  "metricIds": ["repeat"],
  "punchline": "La tecla de repetir tiene fans.",
  "durationSeconds": 8,
  "transition": "slide",
  "type": "repeated-subject"
}
```

Where’s the number three?

I already have it. Why should I ask Claude to give it back to me?

## Let’s change one line

I made a copy of the response and changed `metricIds` from `["repeat"]` to `["total"]`. Both metrics exist. One is the number of projects with the same subject and the other one is the number of commits.

```ts
const draft = structuredClone(response)
const scene = draft.scenes.find(s => s.type === 'repeated-subject')!
scene.metricIds = ['total']

const parsed = output.parse(draft) // OK
verify(data, style, parsed, true)  // Throws
```

Zod is quite happy with an array containing the string `total`. Even if I use an enum with all the available metrics, `total` is still a valid metric. To know which ones I can use in this particular scene I need the result of the analysis. Here’s a simplified version of the check in [verify](src/story/editor.ts).

```ts
const a = d.h.items.find((a) => a.id === x.insightId)
if (!a || x.metricIds.join() !== a.metricIds.join()) fail()
```

I can repeat this test as many times as I want without invoking Bedrock. I find this quite handy when I’m developing applications with LLMs. I can save a response, change one field and write a test for a problem that may be quite difficult to reproduce with a prompt.

## How do I create the video?

With [makePlan](src/story/plan.ts) I get the number three, the names of the repositories and the dates from the local analysis. Now I need to decide when to show them.

Let’s have a look at the English version. The first scene lasts five seconds. At 30 frames per second the second scene should start at frame 150. It starts at frame 138. Why? I use the last 12 frames of the first scene to slide the second one over it.

```ts
const start = frames - (i && transition !== 'cut' ? 12 : 0)
```

The second scene lasts eight seconds, so I need 240 frames. In [React](src/video/Film.tsx) I only need a `Sequence` for each scene.

```tsx
{p.shots.map((s, i) => (
  <Sequence key={s.id} from={s.start} durationInFrames={s.frames}>
    <Page {...{ p, s, i }} />
  </Sequence>
))}
```

In fact, the first screenshot in this post is frame 350. I can render just this frame with Remotion while I’m playing with the layout. No need to generate the whole video to see if `rust-payment-simulator` fits on the cover.

## And the award?

![Git Wrapped gives @gonzalo123 the README Art Club award.](docs/git-wrapped-award.jpg)

Claude selected the repeated subject for the award. Then I ran the application without AI and got exactly the same award.

Quite impressive, isn’t it?

Well, I gave the repeated subject a score of 100. My [local editor](src/story/editor.ts) gives the award to the first story it selects. And if the category is `cover`, I’ve even [hardcoded the name of the award](src/story/plan.ts).

I think I’ll leave the award out of my CV.

Full code in my [GitHub account](https://github.com/gonzalo123/git-wrapped).

By the way, I still need to add a cover to this README. I think I know what the commit message is going to be.
