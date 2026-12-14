# Easy Apply

A helper for QA Automation applications. Load a profile, paste a job, see how the resume matches, optionally rewrite it for that job, and keep a list of applications.

The profile is the only source. Load it from a PDF or type it in. Scores and tailored resumes come from the skills, summary, and experience already there.

## Steps

1. **Paste the job.** Company, role, link, and the full description. On a job page, the bookmarklet can send the open posting instead.
2. **Check the match.** Skill match runs in the browser. It counts required skills from the description that already appear in the profile. “A or B” counts when the profile has one of them. AI review is optional and asks Gemini for a second score.
3. **Tailor the resume.** Gemini rewrites the summary and experience for this job, using only what the profile already says. New skills stay out of the draft. Read it, then Accept or Reject. Changing the job description or the profile clears the draft.
4. **Save.** The application is stored with its scores and a one-column PDF of the resume named on this step. The status starts as the default from Settings.

Original is the profile against this job. Tailored is the accepted rewrite against the same job. AI is Gemini’s opinion and stays empty until you run AI review.

## Bookmarklet

Open Bookmarklet and drag **Send to Easy Apply** to the bookmarks bar. On a job page, click it. On LinkedIn, open one job on the right first. After the bookmarklet changes, drag it again so the bar is not still running the old script.

## Privacy

Sign in to sync the profile and applications. Export writes a JSON backup on this computer.

The Gemini key stays in this browser and is not saved to the account. Name, email, phone, city, and links are not sent to Gemini. Gemini receives the target role, summary, skills, experience, projects, education, and the job text.

If Gemini says the model is in high demand, wait and try again, or switch to another model in Settings.

## Run

```bash
npm install
npm test
npm run dev
```

Only skills from the profile go into the resume. Fill a gap only when it is real experience.
