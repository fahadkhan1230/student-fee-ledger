# AI_USAGE

> এই ফাইল আপনার নিজের সত্যি অভিজ্ঞতা দিয়ে শেষ করুন। নিচের অংশ প্রাথমিক খসড়া; “আমি যা যাচাই করলাম” অংশ আপনাকেই লিখতে হবে।

## কোন tool কোথায়
- **Claude (Anthropic)**: backend (.NET API, EF Core model, locking ও receipt লজিক), React UI, CSS, README, DECISIONS-এর প্রথম খসড়া।
- Frontend `npm run build` দিয়ে compile যাচাই হয়েছে। Backend আমার AI-এর পরিবেশে compile/run করা হয়নি (NuGet access ছিল না), তাই নিজের মেশিনে `dotnet build` ও `dotnet test` চালিয়ে দেখেছি কি না নিচে লিখুন।

## AI যেখানে ভুল করতে পারত / করেছে (আপনি পূরণ করুন)
- [ ] ...  (উদাহরণ: Postgres sequence দিয়ে receipt নম্বর বানাতে চেয়েছিল, কিন্তু rollback-এ gap হয় বলে বদলেছি।)
- [ ] ...

## আমি যা যাচাই করলাম (আপনি পূরণ করুন)
- [ ] একসাথে ২০টা payment পাঠিয়ে due-র বেশি হয় না এবং receipt ফাঁকহীন থাকে।
- [ ] দুইবার Reverse চাপলে ২য়টা 409 আসে।
- [ ] Fee বদলালে পুরনো student-এর সংখ্যা বদলায় না।
- [ ] রাত ১১:৫৯ ও ১২:০১ (Dhaka) সময়ের payment আলাদা দিনের report-এ যায়।
