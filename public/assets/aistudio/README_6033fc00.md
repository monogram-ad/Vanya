# PROJECT VISION — Emergency Healthcare Resource Allocation

> **Hackathon Track 3: PROJECT VISION (Cognition AI Hackathon)**  
> Minimum Viable Product (MVP) for Emergency Resource Coordination, Fleet Dispatch & Clinical Stock Balancing.

---

## 1. System Overview & Problem Statement

Modern regional emergency systems experience severe operational bottlenecks during sudden casualty surges. Hospitals face ICU bed shortages, ER saturation, and critical inventory exhaustion (blood, oxygen, ventilators), while dispatchers operate with fragmented data.

**PROJECT VISION** provides an integrated command-and-control emergency coordination system connecting emergency callers, ambulance fleets, and regional hospitals with **explainable, truthful AI resource allocation**.

### ⚠️ Strict Safety & Regulatory Compliance
* **No Diagnostic Claims:** In compliance with medical device and competition regulations, this system **strictly does not diagnose medical conditions, recommend clinical therapies, or replace professional human medical judgement**.
* **Logistics & Allocation Only:** The platform exclusively coordinates logistical routing, bed reservations, inventory transfers, and fleet dispatch.
* **Human-in-the-Loop:** All dispatch approvals and inter-hospital transfers mandate explicit human authorization by certified clinicians or emergency dispatchers.

---

## 2. Core Modules & Problem Statement Coverage

| Required Module | Implementation in Project Vision | Technical Details |
| :--- | :--- | :--- |
| **SOS Emergency Request System** | `SOSIntake.jsx` & `/api/sos` | Real-time intake form with GPS coordinate picking on map, dispatcher-selected severity (`P1`/`P2`/`P3`), patient counts, and clinical facility requirements. |
| **Ambulance Tracking & Fleet** | `dispatch.js` & `Map.jsx` | 10-unit fleet (ALS & BLS) with real-time transit simulation, dynamic route polylines, and status transitions (`available` → `dispatched` → `en_route_hospital` → `at_hospital`). |
| **Nearby Hospital Discovery** | `HospitalsInventory.jsx` & `/api/hospitals/nearby` | Spatial discovery of regional facilities ranked by Haversine distance and clinical specialties (trauma, cardiac, burns, pediatric, maternity). |
| **Bed Capacity Monitoring** | `CommandCenter.jsx` & `/api/state` | Live tracking of ICU, general, and ventilator beds with automatic bed reservations on dispatch approval. |
| **Medical Inventory Tracking** | `HospitalsInventory.jsx` & `/api/hospitals/:id/inventory` | Real-time itemized tracking (oxygen cylinders, 8 blood types, ventilator circuits, emergency medications) with minimum threshold breach alerts. |
| **ER Load Management** | `HospitalsInventory.jsx` & `matching.js` | Live ER patient load saturation monitoring with hard filters to prevent routing to overwhelmed (>100% capacity) departments. |
| **Patient Transfer Coordination** | `Transfers.jsx` & `/api/transfers` | Inter-hospital load balancing. **Mandates certified clinician authorisation** (`authorised_by_text`) before reallocating beds. |
| **Supply Re-Allocation** | `SupplyReallocation.jsx` & `/api/supplies/scan` | Automated buffer scanning matching deficit hospitals with surplus donors (>2x threshold) and tracking delivery. |
| **AI Resource Matcher** | `matching.js` & `DispatchConsole.jsx` | Multi-factor explainable recommendation engine evaluating ETA (35%), Beds (25%), ER Load (20%), Specialty (10%), and Stock (10%). |
| **Crisis Surge Simulation & Admin** | `AdminPanel.jsx` & `simulation.js` | Instant simulation of 3 catastrophic scenarios (*Building Collapse*, *Highway Pileup*, *Yamuna Flood*) with one-click baseline state reset. |

---

## 3. System Architecture

```mermaid
flowchart TD
    subgraph Client ["Client (React + Vite + Tailwind + Leaflet)"]
        UI[Command Center Dashboard]
        Intake[SOS Incident Intake]
        Console[AI Dispatch Console]
        Admin[Surge & Crisis Simulator]
    end

    subgraph Server ["Server (Node.js + Express + SSE)"]
        Router["API Router (/api/*)"]
        SSE["Server-Sent Events Stream (/api/stream)"]
        Matcher["AI Matching Service (Weighted Allocation)"]
        Sim["Fleet Movement & Crisis Simulator"]
        AI["LLM Rationale / Deterministic Fallback"]
    end

    subgraph DB ["Database (SQLite via better-sqlite3)"]
        Hosp[(Hospitals & Bed Status)]
        Amb[(Ambulance Fleet & GPS)]
        SOS[(Emergency SOS Requests)]
        Inv[(Clinical Stock & Blood Bank)]
        Trans[(Authorized Patient Transfers)]
        Events[(Audit Log Stream)]
    end

    UI <-->|SSE State Updates| SSE
    UI <-->|REST Requests| Router
    Intake --> Router
    Console --> Router
    Admin --> Router

    Router --> Matcher
    Router --> Sim
    Router --> AI
    Matcher --> Hosp
    Matcher --> Inv
    Sim --> Amb
    Router --> DB
```

---

## 4. Multi-Factor AI Matching Formula

When an incident is reported, eligible facilities are filtered (dropping hospitals with 0 available beds for required care or saturated emergency rooms) and scored using a weighted evaluation model:

$$\text{Score} = 0.35 \cdot S_{\text{ETA}} + 0.25 \cdot S_{\text{Beds}} + 0.20 \cdot S_{\text{ER}} + 0.10 \cdot S_{\text{Specialty}} + 0.10 \cdot S_{\text{Stock}}$$

* **Travel Time ($S_{\text{ETA}}$, 35%):** Computed via Haversine distance and urban traffic speeds ($\approx 30\text{ km/h}$). Shorter travel times yield higher scores.
* **Bed Availability ($S_{\text{Beds}}$, 25%):** Ratio of currently free relevant beds (ICU or general) to total capacity.
* **Emergency Department Load ($S_{\text{ER}}$, 20%):** Inverted percentage of emergency room saturation: $(1 - \text{load}/\text{capacity}) \times 100$.
* **Specialty Alignment ($S_{\text{Specialty}}$, 10%):** Binary match checking if the facility is credentialed in the required field (burns, pediatric, trauma, cardiac).
* **Critical Stock Buffer ($S_{\text{Stock}}$, 10%):** Stock verification for required item types (e.g. matching specific blood group availability).

---

## 5. Local Setup & Installation

### Prerequisites
* Node.js v18+
* npm v9+

### Quick Start
```bash
# 1. Clone the repository
git clone <YOUR_GITHUB_REPO_URL>
cd vision-dispatch

# 2. Install root and client dependencies
npm run install:all

# 3. Start development environment (concurrent client and server)
npm run dev
```

* **Client UI:** `http://localhost:5173` (proxied to API)
* **Unified Production Server:** `http://localhost:3001`
* **Health Check:** `http://localhost:3001/api/health`

### Environment Variables
Copy `.env.example` to `.env`:
```env
PORT=3001
NODE_ENV=development
SIM_SPEED=20
LLM_API_KEY=
LLM_BASE_URL=https://generativelanguage.googleapis.com/v1beta/openai
LLM_MODEL=gemini-2.0-flash
```
*(Note: If `LLM_API_KEY` is not provided, the system automatically uses the zero-dependency deterministic factual explanation engine).*

---

## 6. Live Demo Script (8-Minute Presentation Guide)

1. **Minute 0:00 - 1:30 (The Problem & Command Center):**
   * Open `Command Center`. Showcase the real-time Leaflet Dark Map of Delhi-NCR with 8 hospitals, 10 moving ambulances, and regional stat cards.
2. **Minute 1:30 - 3:00 (Incident Intake & Explainable AI Matching):**
   * Switch to `SOS Intake`. Click the map to drop an incident pin. Select `P1 Critical` trauma needing ICU and $O^-$ blood.
   * Switch to `Dispatch Console`. Click **Run AI Resource Matcher**.
   * Highlight the **multi-factor score breakdown** and note that the Northern Emergency hospital (which has 0 free ICU beds) was **strictly excluded**.
3. **Minute 3:00 - 4:30 (Human Approval & Live Movement):**
   * Click **Approve Dispatch**. Watch hospital free ICU beds decrement in real-time.
   * Point out the animated ambulance route line and live ETA countdown.
4. **Minute 4:30 - 6:00 (Surge Crisis & Supply Buffer Balancing):**
   * Navigate to `Supply Reallocation`. Click **Scan For Supply Gaps**. Show auto-detected deficit and surplus donor matching.
   * Navigate to `Admin & Crisis Surge`. Trigger **Building Collapse**. Show the dashboard instantly reacting with red warning indicators and new audit events.
5. **Minute 6:00 - 8:00 (Clinical Transfers & Q&A Readiness):**
   * Show `Patient Transfers`. Attempt submission without clinical authorisation (shows required error), then input physician credentials to log transfer.
   * Conclude by demonstrating the **Reset Demo Baseline State** button.

---

## 7. Future Scope & Roadmap
* Direct integration with provincial 112/911 emergency CAD (Computer-Aided Dispatch) telephony streams.
* Live GPS telemetry integration for OBD-II vehicle tracking devices on physical ambulances.
* OSRM (Open Source Routing Machine) turn-by-turn road network routing with live traffic feeds.
* Multi-region federation allowing sovereign health grids to coordinate cross-border disaster relief.
