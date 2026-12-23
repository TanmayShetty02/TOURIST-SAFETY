# TOURIST-SAFETY

**YatraGuard** — *Safe on every trail*

Mobile-first installable web app (PWA) for tourist safety, piloted in **Mysuru (Mysore), Karnataka, India**, with a multi-city Firestore schema ready for Coorg and additional regions.

## Key Features
- **Roles**: Tourist, Rescuer / Homestay Host, Admin
- **Emergency SOS**: Hold 3 seconds to trigger (`Lost`, `Injured`, `Animal`, `Flood`, `Other`) with GPS, accuracy, timestamp, battery level, closest verified police station & hospital from actual location, pre-filled **Send by SMS**, and prominent **Call 112** button.
- **Offline-First Queue**: Queues SOS alerts, location pins, trek points, and geo-fence events offline; clearly displays **Waiting to send** vs **Delivered**.
- **Explore Mysuru**: Verified pilot places (Mysuru Palace, Chamundeshwari Temple, Mysuru Zoo, Karanji Lake, St. Philomena's Cathedral, Brindavan Gardens) with distance, safety tips, nearest police/hospital call buttons, OSRM walking/driving routes, Google Maps links, and offline fallback.
- **Live Safety Map**: Real-time tracking, floating **Call 112** button, **Report my location** pin with rescuer callback support, and nearest verified help centres.
- **Geo-Fencing (Offline)**: Editable safe & risk zones with audio/vibration warnings, Admin ground-survey **"Use my location"** pin tool, and overdue trekker alerts.
- **Yatra Buddies**: Group code location sharing with timestamps.
- **YatraGuard Safety Passport**: Self-contained offline QR code behind an explicit tourist consent toggle.
- **YatraGuard Translate**: English, Kannada, Hindi, Tamil, and Malayalam with Gemini live translation, voice output, and offline emergency phrase cards.
- **Control Room & Admin**: Live map, `New` / `Responding` / `Resolved` SOS workflow, alarm sound, mobile app preview section, multi-city/place manager, and disaster/weather alert publisher.
- **Help Kiosk & Demo Mode**: Large-button tablet mode plus a clearly labelled 5-step simulated walkthrough.

## Run Locally
```powershell
python -m http.server 8090 --bind 127.0.0.1
```
Open `http://localhost:8090` in your browser.

## Configure Firebase & Gemini (Optional)
Open **⚙ Settings** inside the app (or edit `js/config.js`) to add your Firebase Web App config (Auth + Firestore) and Gemini API key. Without keys, the app runs in Local Offline Pilot Mode. Deploy `firestore.rules` to enforce role-based access control.
