# Coach

Get post-set coaching on a laptop from a webcam recording or saved video. Coach counts squats, push-ups, power cleans, Romanian deadlifts, bench presses, biceps curls and running jumps after recording. You can add rep markers for any exercise. Recordings contain video only and stay in the browser until you save them.

## Run locally

Use Node.js 22.12+ and Chrome or Edge. In the repository directory run:

```sh
npm ci
npm run dev
```

Open the localhost URL printed in the terminal. First launch downloads Google's versioned Pose Landmarker Lite model and verifies its SHA-256. The application serves inference assets from your computer. Use `npm test` for the counter tests and `npm run build` for the static production bundle.

To run the saved-recording browser regression, install the test browser once with `npx playwright-core install chromium --only-shell`, then run `npm run test:import`. It exercises the download and import flow with a simulated webcam.

## Workout and nutrition log

Open **Log** to see a day's sets, reps, calories and macros. Choose **Log set** for an unfilmed exercise, or select **Log this set** in Feedback to carry over its exercise, marked and detected reps, and coaching cue. Confirm the count and optionally enter weight in pounds or kilograms. Saving the same reviewed set again edits its entry.

Use **Log meal** to enter the calories and macros for the portion you ate. You can leave unknown values blank. Browse previous dates or select **Edit** beside a set or meal to correct or delete it.

**Log meal → Estimate from a photo** suggests dish names from a close-up using the [Google AIY food classifier](https://www.kaggle.com/models/google/aiy/tfLite/vision-classifier-food-v1/1). Select the closest preparation and check the edible weight. Coach starts with a reference serving and scales calories, protein, carbs and fat to your grams. Choose **Use estimate**, adjust the draft if needed, then **Save**. Recipes and cooking oil can change the estimate. For a plate with separate foods, log each portion separately. Photos are processed in the browser and discarded when the editor closes. The food catalog contains the 5,431 records with energy and all three macros in the [USDA FNDDS October 2024 download](https://fdc.nal.usda.gov/download-datasets/). Each row stores the USDA description, FDC ID, kcal, protein, carbs and fat per 100 g, followed by a reference portion and its gram weight.

**Log → Workout → Next session** uses your latest logged set for the selected exercise through the date you are viewing. For strength work it compares a preceding session at the same recorded resistance. Suggestions for power cleans and running jumps prioritize the saved technique cue. Recommendations update when entries are edited, deleted or synced.

### Access your log from another device

Open **Log → Sync across devices → Sign in with Google**. The first time, check the Google email shown, then use your original Coach access key to link that account to your existing journal. If this browser already has the key, Coach fills it in. After you link the account, the old key stops granting access. On another device, open [the hosted log](https://bevan-coach.vercel.app/?view=log) and choose the same Google account. Sign out on a shared device to hide its downloaded journal in Coach.

Coach saves edits locally first, including voice entries. While connected it syncs after changes, when you return to the app, when connectivity returns, and once a minute while viewing the log. **Sync now** refreshes immediately. An offline edit can sync once that browser is open and online again. If both devices independently change an entry, choose the version to keep in the sync panel. Disconnecting keeps downloaded entries in that browser. Clearing site data removes local copies and any changes that have not synced.

The hosted API stores the journal and account binding in a private Vercel Blob store. Configure a Google OAuth **Web application** client with the hosted origin and the localhost origins used for capture (e.g. `http://127.0.0.1:5173` and `http://localhost:5173`). Set `GOOGLE_CLIENT_ID` in the production environment and redeploy. Coach verifies Google ID tokens on the server and uses a revocable, 30-day HttpOnly session cookie. The stable Google account ID owns the journal.

For a separate deployment, connect a private Blob store, set `COACH_LOG_KEY_HASH` to the SHA-256 hex digest of a random 32-byte base64url claim key and update the local API proxy in `vite.config.js`. Existing key-based sync remains available before the journal is claimed if Google sign-in has not yet been configured.

## First workout

1. Choose an exercise before opening a video or starting a recording. Follow the framing hint. For squats, push-ups and bench presses, begin at the top. Start Romanian deadlifts standing and curls with your arms down. For power cleans, include the low setup before the first pull.
2. Select **Open camera**, **Start set**, then **End set**. You can also use **Open video** to review a saved set under the selected exercise.
3. In **Feedback**, read the assessment and next-set cue alongside the replay. Coach judges receiving height from the visible hip and knee, uses recovery time as a within-set reference, and compares lowering pace and range across tracked squats or push-ups. Select a rep to see its measured phase times. **Next set** returns to setup, and **Feedback** reopens the current set until you start another capture or import. **Annotated frames** shows the actual moments behind a measured cue, with the joint marked and its estimated angle displayed. Select a timestamp to pause the replay at that frame. Select the suggested replay to watch the movement, or select a numbered rep to replay it. Use **Half speed** to inspect the movement. In manual mode, seek to the beginning of each rep and select **Mark rep at playhead**. You can also add markers for missed automatic reps.
4. **Save clip** downloads the original recording. Starting another set or leaving the page clears the current review and its markers.

Coaching runs locally using rules over the measured pose. For cleans it looks at the catch and recovery. The front-rack frame highlights the visible elbow angle and rings the wrist. Coach compares elbow and wrist height to the same shoulder in the image. Wrist bend, grip pressure and bar contact are outside this measurement. For squats and push-ups it compares lowering time and joint bend across tracked reps. Limited tracking produces a camera or recording cue. The new hinge, press and curl modes compare range and lowering time across reps. Other exercises use manual comparison. Coaching cues draw on the [Catalyst Athletics power clean guide](https://www.catalystathletics.com/exercise/67/Power-Clean/) and the ACE exercise guides for the [squat](https://www.acefitness.org/resources/everyone/exercise-library/135/bodyweight-squat/) and [push-up](https://www.acefitness.org/resources/everyone/exercise-library/41/push-up/).

| Exercise | What Coach tracks | Rep detection |
| --- | --- | --- |
| Squat | Hip, knee and ankle on the more visible side | Knee angle ≥158°, then ≤112°, then ≥158° |
| Push-up | Shoulder, elbow and wrist on the more visible side | Elbow angle ≥155°, then ≤100°, then ≥155° |
| Power clean (experimental) | Wrist, elbow, shoulder, hip, knee and ankle on a visible side | Low setup near the knees, pull, front-rack catch above parallel, then a standing finish in the rack |
| Romanian deadlift | Shoulder, hip and knee from the side | Standing hip angle ≥158°, hinge ≤120° (or ≤145° with the visible wrist reaching knee height), then standing again |
| Bench press | Shoulder, elbow and wrist from bench height | Elbow ≥155° with wrist above elbow, ≤105° at the bottom, then press to extension |
| Biceps curl | Same-side shoulder, elbow and wrist during a simultaneous curl | Elbow ≥150° with hand down, ≤75° at the top, then lower to extension |
| Running jump | Final two approach contacts and visible arm swing | Moving approach, airborne feet and rising hips, then landing |
| Other exercise | Manual replay | Mark each rep at the playhead |

**Running jump (experimental)** is for two-foot approach jumps. Choose **Running jump** or say **“Hey Coach, start a running jump set.”** Use a fixed side view on level ground and include one athlete’s last three steps, shoes, hands and landing. Coach targets 24 samples per second and looks for horizontal approach movement followed by rising hips, both feet in the air and a return to the floor.

Select a jump to replay the estimated takeoff, apex and landing. When both shoe contacts are distinct, the penultimate and final plant frames mark each foot and show the elapsed time between them. When the same wrist is visible through the plant and takeoff, compare the backswing and arm-drive frames. The cue describes that wrist. Occlusion, panning and an approach toward the lens can hide the sequence. The coaching cue follows the [University of Calgary approach jump drill](https://ucalgary.ca/shred-injuries/all-sports/volleyball/approach-jumps-controlled).

For the strength lifts other than power cleans, Coach samples pose eight times per second. Each rep takes at least 0.45 seconds from the last extended sample to the return. All three landmarks on one side must be in frame with visibility of at least 0.65. Gaps of more than 0.4 seconds between reliable samples reset the sequence. The thresholds are initial counting heuristics. Compare the count with your own recordings before relying on it.

For power cleans, Coach targets 16 samples per second and uses wrist position as a proxy for the bar. Frame the whole body and keep the near wrist and elbow visible during the catch. When Coach sees a pull and a catch followed by lowered hands before standing, it flags a likely missed recovery and links both frames. A lighter practice single can help you test the finish. Clip timing alone cannot establish that a load was too heavy. A complete rep needs an observed pull, a shoulder-height catch with bent knees, and at least 0.1 seconds of visible standing finish. A gap longer than 0.25 seconds resets the sequence. These are initial pose-based estimates. Occlusion, very shallow catches and unusual camera angles can cause misses. Review the numbered markers and add missed reps at the playhead.

For power-clean feedback, film a level side view. Coach compares the visible elbow angle early in the pull, upper-arm inclination at the catch, and changes in knee angle through recovery. A pull cue needs consecutive measurements from the same arm before the hands pass mid-thigh. A low-elbow cue needs a sustained downward upper-arm slope. The thresholds are video heuristics. A straight elbow or knee measures about 180°, while a level upper arm measures 0° of inclination.

## Voice controls

With voice enabled, Coach confirms recording and replay aloud and speaks the next-set cue for the analyzed exercise. Wait for Coach to finish, then say **“Hey Coach, repeat the cue”** to hear it again. **Hear cue** also works with the microphone off. Select **Stop cue** to interrupt playback.

The app ships local MP3s generated with Qwen3-TTS from the selected Coach voice. The successful running-jump cue uses the original recording. For log readbacks, Coach plays the saved amounts and units in sequence. New spoken lines need a matching audio file in `public/coach-voice` and entry in `src/spoken-lines.json`.

Select **Enable voice** and allow microphone access. With the Coach page open and listening, say **“Hey Coach, start a push-up set.”** You can also say **“Hey Coach”** on its own. When the status reads **Listening for your command…**, give one command within eight seconds. Use the wake phrase again for each new command.

- **“Hey Coach, start set”** records the selected exercise. Name any listed lift, for example **“Hey Coach, start a bench press set.”** “Curl” and “RDL” also select their respective lifts.
- **“Hey Coach, end set”** finishes recording.
- **“Hey Coach, replay rep two”** plays the second marker during review.
- **“Hey Coach, log that set at 135 pounds.”** Saves the reviewed exercise, rep count and coaching cue. Weight is optional. Repeating the command updates the same entry.
- **“Hey Coach, log bench press for five reps at 60 kilograms.”** Logs an unfilmed set for today. Use a listed exercise, a whole rep count, and pounds or kilograms if you include weight.
- **“Hey Coach, log lunch, 600 calories and 35 grams of protein.”** Use breakfast, lunch, dinner, snack or meal. Include at least one amount for calories, protein, carbs or fat. Omitted values stay blank. Coach reads the saved quantities aloud and shows the entry in **Log**.

**Turn voice off** stops listening. The wake phrase uses the browser’s speech recognition while the page is running. The browser may send audio to its speech service while listening. If the browser reports a network error or lacks speech recognition, Coach switches to its local English recognizer. Allow microphone access if prompted and wait for **Listening on this device** before speaking. On-device recognition processes audio locally. The first dev start or build downloads and checksum-verifies the approximately 41 MB [Vosk English model](https://alphacephei.com/vosk/models). Subsequent runs reuse the file.

## Playback

For new webcam sets, Coach captures timestamped images alongside the video and analyzes those images directly. If playback fails, the replay controls use the captured images at the exercise’s sampling rate. Save Clip still exports the browser recording.

If the browser cannot decode or seek a saved WebM, Coach uses local FFmpeg to read images directly from the file for analysis and sampled replay. For other formats it tries a silent WebM conversion first and can also use image replay if playback fails. Save Clip downloads the original file, including when conversion fails.

Target-hardware benchmarks are pending.

Pose inference uses [MediaPipe Pose Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker).
