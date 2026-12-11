# Vanya

An emergency healthcare coordination and mental wellbeing web app. Users talk to Avni, a voice avatar, who handles everyday wellbeing chats and, when something serious comes up, helps find a hospital bed and an ambulance nearby.

Live: https://vanya-ai.ai.studio

Built for the problem statement: *AI for Healthcare - early symptom triage, mental-wellbeing support and access to care in underserved areas.*

Vanya does not diagnose, prescribe or replace a doctor. It only listens, collects emergency details and coordinates resources.

## What it does

- **Avni, the chat avatar.** Voice and text, live captions, Hinglish by default. Also supports Hindi, Tamil, Telugu, Bengali, Marathi, Kannada, Malayalam, Punjabi, Gujarati and English.
- **Wellbeing mode.** Active listening, simple breathing exercises, and helpline referrals (Tele-MANAS 14416, Kiran 1800-599-0019).
- **Emergency mode.** Picks up serious cases from chat and pulls out name, location, complaint, consciousness and breathing.
- **Bed Allotment tab.** Stays locked for casual chats and minor symptoms. It unlocks only when the AI judges a case critical, which discourages bed hoarding. From there you see nearby hospitals with live beds and ETA, hold a bed and confirm an ambulance.
- **Satellite map.** Follows the city mentioned in chat. Hover a hospital for ICU, emergency, general, ventilator and oxygen counts, ER load and ETA.
- **Hospital network.** 35 hospitals and 24 ambulances across Delhi (10), Haryana (7), Uttar Pradesh (8), Chandigarh (3) and Punjab (7). Matching considers distance, specialty, free beds and ER load.
- **Login and tokens.** Standard users get 3 emergency requests per 4 hours. Social workers verified by a hospital get up to 30, and are listed in a community directory.
- **Hospital portal** at `/hospitals`. Staff update bed counts, see incoming holds and SOS requests, and approve social worker applications.

## Tech

React, TypeScript, Tailwind, Express, SQLite, Server-Sent Events for live updates, Esri World Imagery for the map.

## Run locally

```bash
git clone <repo-url>
cd vanya
npm install
cp .env.example .env   # add your API key
npm run dev
```

Put `idle.mp4` and `talking.mp4` (the avatar clips) in `/public`.

## Note

This is a prototype. Don't rely on the bed and ambulance data for a real emergency unless it is connected to live hospital sources.

## Authors

| Name | Role | GitHub | LinkedIn |
|---|---|---|---|
| `Aditya` | `Backend` | [@username](https://github.com/monogram-ad) | [profile](https://linkedin.com/in/monogram-ad) |
| `Asmi` | `Frontend` | [@username](https://github.com/asmichopra07-hue) | [profile](https://linkedin.com/in/asmi-chopra-658273380) |

`HEHEHE`, `VIPS-TC`, `Hackathon`
