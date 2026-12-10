# Student Fee ও Due Ledger

.NET 8 (Minimal API + EF Core) · PostgreSQL · Redis · React 18 (Vite)

## আগে যা লাগবে
.NET 8 SDK, Node 18+, Docker (Postgres ও Redis চালানোর জন্য; নিজের Postgres/Redis থাকলে Docker লাগবে না)।

## চালানোর ধাপ

```bash
# 1) Postgres + Redis
docker compose up -d

# 2) Backend  -> http://localhost:8080
cd backend/Ledger.Api
dotnet run

# 3) Frontend -> http://localhost:5173   (নতুন terminal)
cd frontend
cp .env.example .env
npm install
npm run dev
```

প্রথমবার চালানোর সময় backend নিজেই table তৈরি করে (Postgres প্রস্তুত না হলে ৩০ সেকেন্ড পর্যন্ত অপেক্ষা করে)।
প্রথমে **Setup** পেজে একটা branch ও একটা program বানিয়ে নিন, তারপর ভর্তি → টাকা নেওয়া।

## Environment variable

| নাম | ডিফল্ট |
|---|---|
| `POSTGRES_CONNECTION` | `Host=localhost;Port=5432;Database=ledger;Username=postgres;Password=postgres` |
| `REDIS_CONNECTION` | `localhost:6379` |
| `ASPNETCORE_URLS` | `http://localhost:8080` |
| `VITE_API_URL` (frontend) | `http://localhost:8080` |

## Test চালানো
```bash
cd backend/Ledger.Tests
dotnet test
```
Unit test গুলো টাকার rounding (৮৭.৫ → ৮৮ সহ) আর মোবাইল নম্বর যাচাই কভার করে।
Concurrency (একই student-এ একসাথে payment, receipt নম্বরের ধারাবাহিকতা) এখনো স্বয়ংক্রিয় test-এ নেই; নিচে "ম্যানুয়াল যাচাই" দেখুন।

## ম্যানুয়াল যাচাই (concurrency)
একটা student-এর due ১০০০ টাকা হলে `POST /students/{id}/payments` দিয়ে একসাথে ২০টা ৩০০ টাকার request পাঠান
(একাধিক backend instance চালালে আরও ভালো: `ASPNETCORE_URLS=http://localhost:8081 dotnet run`)।
ঠিক ৩টা সফল হবে, বাকিগুলো 422 পাবে; receipt নম্বর ধারাবাহিক থাকবে।

## API
`POST/GET /branches` · `POST/GET /programs` · `PATCH /courses/{id}` · `POST/GET /students` · `GET /students/{id}` ·
`POST /students/{id}/payments` · `POST /payments/{id}/reversal` · `GET /branches/{id}/collections?date=YYYY-MM-DD`

Error সবসময় `{ "message": "..." }` আকারে আসে (400 ভুল input, 404 পাওয়া যায়নি, 409 সংঘাত/ডাবল reverse, 422 due-এর বেশি টাকা)।
