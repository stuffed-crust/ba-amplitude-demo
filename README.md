# British Airways booking demo (Amplitude)

Static demo site for an Amplitude demo of project **[AK] - British Airways (934629)** in the AmpliDemo org.
Not affiliated with British Airways. No real bookings or payments.

- **Analytics + Autocapture + Session Replay** (100% sample) via the Amplitude Browser SDK, self-hosted in `vendor/`.
- **Experiment**: flag `seat-map-abandoned-reduction` (control / treatment) is evaluated on the seat map.
  Force a variant for a demo with `?variant=treatment` or `?variant=control`.

## Configure
Edit `config.js`:
- `AMPLITUDE_API_KEY`: project 934629 API key.
- `EXPERIMENT_DEPLOYMENT_KEY`: client deployment key from Experiment → Deployments.

## Journey and events
Home search → `Flight Search Submitted` → flight list → `Flight Selected` → seat map → `Seat Map Opened`,
`Seats Purchased` / `Seat Map Abandoned` → `Payment Started` → `Booking Confirmed` → `Feedback Survey Submitted`.
Also: `Destination Browsed`, `Search Dates Changed`, `Fare Rules Viewed`, `Fare Alert Set`, `Cabin Upgrade Offer Viewed`,
`Cabin Upgrade Clicked`, `Avios Part-Pay Applied`, `Contact Centre Call Requested`, `Booking Abandoned`, `session_ended`.
