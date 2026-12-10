# DECISIONS

## Receipt নম্বর (১০ digit, ধারাবাহিক, ফাঁকহীন)
- ফরম্যাট: `BBB` (branch code, ৩ digit) + `SSSSSSS` (branch-এর ক্রমিক নম্বর, ৭ digit)। যেমন `0010000042`।
  প্রতি branch-এ সর্বোচ্চ ৯৯,৯৯,৯৯৯টি receipt, সর্বোচ্চ ৯৯৯টি branch।
- `branches.LastSerial` কলামে `UPDATE … SET LastSerial = LastSerial + 1 RETURNING` চলে **payment insert-এর একই transaction-এ**।
  Transaction rollback হলে counter-ও ফেরত যায়, তাই কোনো নম্বর বাদ পড়ে না; row lock থাকায় দুইবারও হয় না।
  Postgres `SEQUENCE` ইচ্ছা করে ব্যবহার করিনি, কারণ sequence rollback হলেও ফেরত আসে না (gap তৈরি করে)।
- Trade-off: একই branch-এর সব payment ওই এক row-এর lock-এ অল্প সময়ের জন্য সিরিয়াল হয়। এক branch-এ শত শত payment/মিনিট হলে এটা সমস্যা নয়।
  আরও বেশি load হলে branch-ভিত্তিক counter shard করা যেত, কিন্তু তাতে "ধারাবাহিক নম্বর" শর্ত জটিল হতো।
- Reverse হওয়া payment-এর receipt নম্বর row-এ থেকে যায়, তাই কেউ সেটা আর পায় না।

## Concurrency (একাধিক cashier, একাধিক instance)
- Payment ও reversal উভয়েই transaction-এর শুরুতে `SELECT … FOR UPDATE` দিয়ে **student row lock** করে, তারপর due হিসাব করে।
  Lock Postgres-এ, তাই যত instance-ই চলুক কাজ করে; in-process lock ব্যবহার করিনি।
- Lock-এর ক্রম সবসময় student → branch counter, তাই deadlock হয় না।
- Reversal একবারই: lock-এর ভেতরে চেক + `reversals.PaymentId`-এ unique constraint (শেষ নিরাপত্তা)। দ্বিতীয়বার → 409।

## Double-click
- UI: `useAction` hook একটা `ref` flag দিয়ে চলমান action-এর সময় দ্বিতীয় click বাতিল করে (state update-এর আগেই কাজ করে) এবং button disable থাকে।
- Server: payment form প্রতিটি নতুন input-এর জন্য `Idempotency-Key` পাঠায়; `payments.IdempotencyKey` unique, তাই network retry বা দুই tab থেকে একই key এলে একই payment ফেরত আসে, নতুন হয় না।
  অঙ্ক বা সময় বদলালে নতুন key তৈরি হয়।

## টাকার হিসাব
- সব টাকা `int` (পূর্ণ টাকা)। Discount হিসাব `decimal`-এ: `fee × pct ÷ 100`, `MidpointRounding.AwayFromZero` (৮৭.৫ → ৮৮)। Float ব্যবহার করিনি।
- UI-র আগাম হিসাব integer math দিয়ে একই নিয়মে করা, কিন্তু চূড়ান্ত সংখ্যা সবসময় server-এর।
- ভর্তির সময় `TotalFee/TotalDiscount/TotalPayable` এবং প্রতিটি course-এর fee **student-এর নিজের row-এ snapshot** হয়ে থাকে। তাই পরে course fee বদলালেও পুরনো student অপরিবর্তিত।
- Due কোথাও সংরক্ষণ করা হয় না, প্রতিবার `TotalPayable − Σ(reverse না হওয়া payment)` থেকে হিসাব হয় (দুই জায়গায় সংখ্যা মিলে না যাওয়ার ঝুঁকি নেই)।

## সময় ও "দিন"
- DB-তে সব সময় UTC (`timestamptz`)। "দিন" মানে Asia/Dhaka। Server fixed +06:00 offset ধরে (বাংলাদেশে DST নেই), তাই container-এ tzdata না থাকলেও কাজ করে।
- Collection: payment গোনা হয় `ReceivedAt`-এর দিনে; reversal গোনা হয় `ReversedAt`-এর দিনে, **মূল payment-এর branch-এ** (`Reversal.BranchId`)। তাই পরে reverse হলে পুরনো দিনের report বদলায় না।
- UI সব সময় `Intl.DateTimeFormat` + `timeZone: 'Asia/Dhaka'` দিয়ে দেখায়। "টাকা নেওয়ার সময়" input Dhaka wall-clock ধরা হয়, পাঠানোর সময় `+06:00` যোগ করে UTC করা হয়।
- `receivedAt` ভবিষ্যতের হলে 400 (spec-এ কোড বলা নেই, তাই ভুল input হিসেবে 400 নিয়েছি)।

## অন্যান্য ধরে নেওয়া বিষয়
- **Payment-এর branch** = cashier যে branch dropdown-এ বেছেছেন। Student-এর "ভর্তির branch" আলাদা সংরক্ষিত; অন্য branch-এও টাকা নেওয়া যায় (brief অনুযায়ী)।
- **একই মোবাইল + একই program-এ দ্বিতীয়বার ভর্তি** 409। একই মোবাইলে ভিন্ন program-এ ভর্তি চলবে। এটা ডাবল-এন্ট্রি ঠেকাতে।
- মোবাইল: বাংলাদেশি `01[3-9]XXXXXXXX`; `+880`/`880`, space, dash সরিয়ে স্বাভাবিক করে রাখা হয়।
- Program-এর নাম ও branch-এর নাম unique।
- Course-এ fee সব সময় > ০। Discount ১০০% হলে payable ০ হয় এবং due ০; তখন কোনো টাকা নেওয়া যায় না।
- Payment মুছা/বদলানোর কোনো endpoint নেই। Production-এ DB trigger বা permission দিয়ে `payments` টেবিলে UPDATE/DELETE বন্ধ করতাম।

## Redis কী রাখে
- `GET /branches` ও `GET /programs`-এর response (TTL ৬০ সেকেন্ড, লেখার পর key মুছে দেওয়া হয়)। এগুলো প্রতিটি পেজে বারবার পড়া হয়, কিন্তু কদাচিৎ বদলায়।
- **টাকার হিসাব, due, receipt কখনো cache হয় না** — ভুল cache মানে ভুল টাকা। ভর্তি/payment সবসময় Postgres থেকে পড়ে।
- Redis বন্ধ থাকলে request ব্যর্থ হয় না, শুধু DB থেকে পড়ে (warning log হয়)।

## Production-এ গেলে যা বদলাতাম
- `EnsureCreated`-এর বদলে EF migrations।
- Login/role (cashier vs admin) ও audit log (কে reverse করল)। এখন brief অনুযায়ী login নেই।
- Student তালিকায় pagination (এখন সর্বোচ্চ ১০০০টি)।
- CORS কেবল নির্দিষ্ট origin-এর জন্য; HTTPS; rate limit; health check endpoint।
- Concurrency-র জন্য Testcontainers দিয়ে integration test এবং load test।
- Reversal-এর পর ভুল payment ঠিক করতে "reverse + নতুন payment" যথেষ্ট; আলাদা "correction" flow লাগলে যোগ করতাম।
