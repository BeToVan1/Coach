# Coach

Review workout sets on a laptop with a webcam or a saved video. Coach counts side-view squats and push-ups and lets you mark reps for any other exercise, including power cleans. Recordings contain video only and stay in the browser until you save them.

## Run locally

Use Node.js 22.12+ and Chrome or Edge. In the repository directory run:

```sh
npm ci
npm run dev
```

Open the localhost URL printed in the terminal. First launch downloads Google's versioned Pose Landmarker Lite model and verifies its SHA-256. The application serves inference assets from your computer. Use `npm test` for the counter tests and `npm run build` for the static production bundle.

To run the saved-recording browser regression, install the test browser once with `npx playwright-core install chromium --only-shell`, then run `npm run test:import`. It exercises the download and import flow with a simulated webcam.

## First workout

1. Choose an exercise before opening a video or starting a recording. Follow the framing hint. For automatic counting, begin at the top so the first rep has a visible start.
2. Select **Open camera**, **Start set**, then **End set**. You can also use **Open video** to review a saved set under the selected exercise.
3. Select a numbered rep to replay it. Use **Half speed** to inspect the movement. In manual mode, seek to the beginning of each rep and select **Mark rep at playhead**. You can also add markers for missed automatic reps.
4. **Save clip** downloads the original recording. Starting another set or leaving the page clears the current review and its markers.

| Exercise | What Coach tracks | Rep detection |
| --- | --- | --- |
| Squat | Hip, knee and ankle on the more visible side | Knee angle ≥158°, then ≤112°, then ≥158° |
| Push-up | Shoulder, elbow and wrist on the more visible side | Elbow angle ≥155°, then ≤100°, then ≥155° |
| Power clean or other exercise | Manual replay | Mark each rep at the playhead |

Coach samples pose eight times per second. Each automatic rep takes at least 0.45 seconds from the last extended sample to the return. All three landmarks on one side must be in frame with visibility of at least 0.65. Gaps of more than 0.4 seconds between reliable samples reset the sequence. The thresholds are initial counting heuristics. Compare the count with your own recordings before relying on it. Manual power-clean review has no automatic bar tracking or technique scoring.

## Voice controls

Select **Enable voice** and allow microphone access. With the Coach page open and listening, say **“Hey Coach, start a push-up set.”** You can also say **“Hey Coach”** on its own. When the status reads **Listening for your command…**, give one command within eight seconds. Use the wake phrase again for each new command.

- **“Hey Coach, start set”** records the selected exercise. You can also name a squat, push-up, or power clean set.
- **“Hey Coach, end set”** finishes recording.
- **“Hey Coach, replay rep two”** plays the second marker during review.

**Turn voice off** stops listening. The wake phrase uses the browser’s speech recognition while the page is running. The browser may send audio to its speech service while listening. If the browser reports a network error or lacks speech recognition, Coach switches to its local English recognizer. Allow microphone access if prompted and wait for **Listening on this device** before speaking. On-device recognition processes audio locally. The first dev start or build downloads and checksum-verifies the approximately 41 MB [Vosk English model](https://alphacephei.com/vosk/models). Subsequent runs reuse the file.

## Playback

For new webcam sets, Coach captures timestamped images alongside the video and analyzes those images directly. If playback fails, the replay controls use the captured images at about eight frames per second. Save Clip still exports the browser recording.

If the browser cannot decode or seek a saved WebM, Coach uses local FFmpeg to read images directly from the file for analysis and eight-frame-per-second replay. For other formats it tries a silent WebM conversion first and can also use image replay if playback fails. Save Clip downloads the original file, including when conversion fails.

The first milestone covers recording and replay. Voice food logging and target-hardware benchmarks are future milestones.

Pose inference uses [MediaPipe Pose Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker).
