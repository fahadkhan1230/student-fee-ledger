using Microsoft.EntityFrameworkCore;
using Npgsql;
namespace Ledger;

public class ApiException(int status, string message) : Exception(message) { public int Status { get; } = status; }

// ---- request / response contracts ----
public record BranchReq(string? Name);
public record CourseReq(string? Name, int? Fee);
public record ProgramReq(string? Name, List<CourseReq>? Courses);
public record FeeReq(int? Fee);
public record AdmitReq(Guid BranchId, Guid ProgramId, string? Name, string? Mobile, List<Guid>? CourseIds, decimal? DiscountPercent);
public record PayReq(Guid BranchId, int? Amount, DateTimeOffset? ReceivedAt);
public record ReverseReq(string? Reason);

public record BranchDto(Guid Id, int Code, string Name);
public record CourseDto(Guid Id, string Name, int Fee);
public record ProgramDto(Guid Id, string Name, List<CourseDto> Courses);
public record StudentRow(Guid Id, string Name, string Mobile, string Program, string Branch,
    int TotalFee, int TotalDiscount, int TotalPayable, int TotalPaid, int Due);
public record EnrolledCourseDto(string CourseName, int Fee);
public record ReversalDto(Guid Id, DateTime ReversedAt, string Reason);
public record PaymentDto(Guid Id, string ReceiptNo, int Amount, DateTime ReceivedAt, Guid BranchId, string BranchName, ReversalDto? Reversal);
public record StudentDetail(Guid Id, string Name, string Mobile, string Program, string Branch, decimal DiscountPercent,
    List<EnrolledCourseDto> Courses, int TotalFee, int TotalDiscount, int TotalPayable, int TotalPaid, int Due, List<PaymentDto> Payments);
public record CollectionLine(string ReceiptNo, string StudentName, int Amount, DateTime At, string? Reason);
public record CollectionReport(string Date, string Branch, int PaymentCount, int PaymentTotal,
    int ReversalCount, int ReversalTotal, int Net, List<CollectionLine> Payments, List<CollectionLine> Reversals);

public static class Api
{
    static readonly TimeSpan Bd = TimeSpan.FromHours(6); // Asia/Dhaka, no DST

    static ApiException Bad(string m) => new(400, m);
    static ApiException NotFound(string m) => new(404, m);

    /// Row lock on the student: serialises payments/reversals for that student across ALL app instances.
    static Task LockStudent(AppDb db, Guid id) =>
        db.Database.ExecuteSqlInterpolatedAsync($"SELECT \"Id\" FROM students WHERE \"Id\" = {id} FOR UPDATE");

    static PaymentDto ToDto(Payment p, string branchName) =>
        new(p.Id, p.ReceiptNo, p.Amount, p.ReceivedAt, p.BranchId, branchName,
            p.Reversal is null ? null : new ReversalDto(p.Reversal.Id, p.Reversal.ReversedAt, p.Reversal.Reason));

    static async Task<StudentDetail> Detail(AppDb db, Guid id)
    {
        var s = await db.Students.AsNoTracking().Include(x => x.Courses).Include(x => x.Branch).Include(x => x.Program)
            .FirstOrDefaultAsync(x => x.Id == id) ?? throw NotFound("Student পাওয়া যায়নি।");
        var pays = await db.Payments.AsNoTracking().Include(p => p.Branch).Include(p => p.Reversal)
            .Where(p => p.StudentId == id).OrderByDescending(p => p.ReceivedAt).ThenByDescending(p => p.ReceiptNo).ToListAsync();
        var paid = pays.Where(p => p.Reversal is null).Sum(p => p.Amount);
        return new StudentDetail(s.Id, s.Name, s.Mobile, s.Program.Name, s.Branch.Name, s.DiscountPercent,
            s.Courses.OrderBy(c => c.CourseName).Select(c => new EnrolledCourseDto(c.CourseName, c.Fee)).ToList(),
            s.TotalFee, s.TotalDiscount, s.TotalPayable, paid, s.TotalPayable - paid,
            pays.Select(p => ToDto(p, p.Branch.Name)).ToList());
    }

    public static void MapApi(this WebApplication app)
    {
        // 1. Branch তৈরি — code is allocated under an advisory lock so two admins can't get the same code
        app.MapPost("/branches", async (BranchReq r, AppDb db, Cache cache) =>
        {
            var name = (r.Name ?? "").Trim();
            if (name.Length is 0 or > 100) throw Bad("Branch-এর নাম ১ থেকে ১০০ অক্ষরের মধ্যে দিন।");
            await using var tx = await db.Database.BeginTransactionAsync();
            await db.Database.ExecuteSqlRawAsync("SELECT pg_advisory_xact_lock(7001)");
            if (await db.Branches.AnyAsync(b => b.Name == name)) throw new ApiException(409, "এই নামে branch আগেই আছে।");
            var code = (await db.Branches.MaxAsync(b => (int?)b.Code) ?? 0) + 1;
            if (code > 999) throw new ApiException(422, "সর্বোচ্চ ৯৯৯টি branch তৈরি করা যায়।");
            var br = new Branch { Name = name, Code = code };
            db.Branches.Add(br);
            await db.SaveChangesAsync();
            await tx.CommitAsync();
            await cache.Drop("branches");
            return Results.Created($"/branches/{br.Id}", new BranchDto(br.Id, br.Code, br.Name));
        });

        // 2. সব branch
        app.MapGet("/branches", async (AppDb db, Cache cache) =>
            Results.Ok(await cache.Remember("branches", () =>
                db.Branches.AsNoTracking().OrderBy(b => b.Code).Select(b => new BranchDto(b.Id, b.Code, b.Name)).ToListAsync())));

        // 3. Course সহ program তৈরি
        app.MapPost("/programs", async (ProgramReq r, AppDb db, Cache cache) =>
        {
            var name = (r.Name ?? "").Trim();
            if (name.Length is 0 or > 150) throw Bad("Program-এর নাম ১ থেকে ১৫০ অক্ষরের মধ্যে দিন।");
            var courses = r.Courses ?? new();
            if (courses.Count == 0) throw Bad("অন্তত একটি course যোগ করুন।");
            foreach (var c in courses)
            {
                if (string.IsNullOrWhiteSpace(c.Name)) throw Bad("প্রতিটি course-এর নাম দিন।");
                if (c.Fee is null or <= 0 or > 10_000_000) throw Bad($"“{c.Name}” course-এর fee ১ থেকে ১,০০,০০,০০০ টাকার মধ্যে পূর্ণ সংখ্যা হতে হবে।");
            }
            if (courses.Select(c => c.Name!.Trim().ToLowerInvariant()).Distinct().Count() != courses.Count)
                throw Bad("একই নামে দুটি course থাকতে পারবে না।");
            if (await db.Programs.AnyAsync(p => p.Name == name)) throw new ApiException(409, "এই নামে program আগেই আছে।");
            var prog = new TrainingProgram { Name = name, Courses = courses.Select(c => new Course { Name = c.Name!.Trim(), Fee = c.Fee!.Value }).ToList() };
            db.Programs.Add(prog);
            await db.SaveChangesAsync();
            await cache.Drop("programs");
            return Results.Created($"/programs/{prog.Id}", new ProgramDto(prog.Id, prog.Name, prog.Courses.Select(c => new CourseDto(c.Id, c.Name, c.Fee)).ToList()));
        });

        // 4. সব program
        app.MapGet("/programs", async (AppDb db, Cache cache) =>
            Results.Ok(await cache.Remember("programs", () =>
                db.Programs.AsNoTracking().OrderBy(p => p.Name)
                    .Select(p => new ProgramDto(p.Id, p.Name,
                        p.Courses.OrderBy(c => c.Name).Select(c => new CourseDto(c.Id, c.Name, c.Fee)).ToList()))
                    .ToListAsync())));

        // 5. Course fee বদল (আগের ভর্তি হওয়া student অপরিবর্তিত, কারণ তাদের fee snapshot আলাদা)
        app.MapPatch("/courses/{id:guid}", async (Guid id, FeeReq r, AppDb db, Cache cache) =>
        {
            if (r.Fee is null or <= 0 or > 10_000_000) throw Bad("Fee ১ থেকে ১,০০,০০,০০০ টাকার মধ্যে পূর্ণ সংখ্যা হতে হবে।");
            var c = await db.Courses.FirstOrDefaultAsync(x => x.Id == id) ?? throw NotFound("Course পাওয়া যায়নি।");
            c.Fee = r.Fee.Value;
            await db.SaveChangesAsync();
            await cache.Drop("programs");
            return Results.Ok(new CourseDto(c.Id, c.Name, c.Fee));
        });

        // 6. ভর্তি
        app.MapPost("/students", async (AdmitReq r, AppDb db) =>
        {
            var name = (r.Name ?? "").Trim();
            if (name.Length is 0 or > 100) throw Bad("Student-এর নাম ১ থেকে ১০০ অক্ষরের মধ্যে দিন।");
            var mobile = Money.NormalizeMobile(r.Mobile) ?? throw Bad("মোবাইল নম্বর ঠিক নয়। উদাহরণ: 01712345678");
            var pct = r.DiscountPercent ?? 0m;
            if (pct < 0 || pct > 100 || decimal.Round(pct, 2) != pct) throw Bad("Discount ০ থেকে ১০০ এর মধ্যে হবে, দশমিকের পর সর্বোচ্চ ২ ঘর।");
            var ids = (r.CourseIds ?? new()).Distinct().ToList();
            if (ids.Count == 0) throw Bad("অন্তত একটি course বাছুন।");
            if (!await db.Branches.AnyAsync(b => b.Id == r.BranchId)) throw NotFound("Branch পাওয়া যায়নি।");
            var program = await db.Programs.AsNoTracking().Include(p => p.Courses).FirstOrDefaultAsync(p => p.Id == r.ProgramId)
                          ?? throw NotFound("Program পাওয়া যায়নি।");
            var chosen = program.Courses.Where(c => ids.Contains(c.Id)).ToList();
            if (chosen.Count != ids.Count) throw Bad("বাছাই করা course এই program-এর নয়।");

            var totalFee = chosen.Sum(c => c.Fee);
            var discount = Money.Discount(totalFee, pct);
            var s = new Student
            {
                BranchId = r.BranchId, ProgramId = program.Id, Name = name, Mobile = mobile, DiscountPercent = pct,
                TotalFee = totalFee, TotalDiscount = discount, TotalPayable = totalFee - discount,
                Courses = chosen.Select(c => new EnrolledCourse { CourseId = c.Id, CourseName = c.Name, Fee = c.Fee }).ToList()
            };
            db.Students.Add(s);
            try { await db.SaveChangesAsync(); }
            catch (DbUpdateException ex) when (ex.InnerException is PostgresException { SqlState: "23505" })
            { throw new ApiException(409, "এই মোবাইল নম্বর দিয়ে এই program-এ আগেই ভর্তি করা হয়েছে।"); }
            return Results.Created($"/students/{s.Id}", await Detail(db, s.Id));
        });

        // 7. সব student, due সহ
        app.MapGet("/students", async (string? q, AppDb db) =>
        {
            var query = db.Students.AsNoTracking().AsQueryable();
            if (!string.IsNullOrWhiteSpace(q))
            {
                var t = q.Trim();
                query = query.Where(s => EF.Functions.ILike(s.Name, "%" + t + "%") || s.Mobile.Contains(t));
            }
            var rows = await query.OrderByDescending(s => s.CreatedAt).Take(1000).Select(s => new
            {
                s.Id, s.Name, s.Mobile, Program = s.Program.Name, Branch = s.Branch.Name,
                s.TotalFee, s.TotalDiscount, s.TotalPayable,
                Paid = db.Payments.Where(p => p.StudentId == s.Id && p.Reversal == null).Sum(p => (int?)p.Amount) ?? 0
            }).ToListAsync();
            return Results.Ok(rows.Select(x => new StudentRow(x.Id, x.Name, x.Mobile, x.Program, x.Branch,
                x.TotalFee, x.TotalDiscount, x.TotalPayable, x.Paid, x.TotalPayable - x.Paid)));
        });

       
        app.MapGet("/students/{id:guid}", async (Guid id, AppDb db) => Results.Ok(await Detail(db, id)));

       
        app.MapPost("/students/{id:guid}/payments", async (Guid id, PayReq r, HttpRequest http, AppDb db) =>
        {
            if (r.Amount is null or <= 0) throw Bad("টাকার অঙ্ক ১ বা তার বেশি পূর্ণ সংখ্যা হতে হবে।");
            var now = DateTime.UtcNow;
            var receivedAt = r.ReceivedAt?.UtcDateTime ?? now;
            if (receivedAt > now) throw Bad("টাকা নেওয়ার সময় ভবিষ্যতের হতে পারবে না।");
            var key = http.Headers["Idempotency-Key"].FirstOrDefault();
            if (key is { Length: > 64 }) throw Bad("Idempotency-Key বেশি লম্বা।");
            var branch = await db.Branches.AsNoTracking().FirstOrDefaultAsync(b => b.Id == r.BranchId) ?? throw NotFound("Branch পাওয়া যায়নি।");
            var payable = await db.Students.Where(s => s.Id == id).Select(s => (int?)s.TotalPayable).FirstOrDefaultAsync()
                          ?? throw NotFound("Student পাওয়া যায়নি।");

            await using var tx = await db.Database.BeginTransactionAsync();
            await LockStudent(db, id);   

            if (key != null)             
            {
                var dup = await db.Payments.AsNoTracking().Include(p => p.Branch).Include(p => p.Reversal).FirstOrDefaultAsync(p => p.IdempotencyKey == key);
                if (dup != null)
                {
                    if (dup.StudentId != id) throw new ApiException(409, "এই Idempotency-Key অন্য student-এর payment-এ ব্যবহার হয়েছে।");
                    return Results.Ok(ToDto(dup, dup.Branch.Name));
                }
            }

            var paid = await db.Payments.Where(p => p.StudentId == id && p.Reversal == null).SumAsync(p => (int?)p.Amount) ?? 0;
            var due = payable - paid;
            if (r.Amount > due)
                throw new ApiException(422, due == 0 ? "এই student-এর কোনো due নেই।" : $"Due মাত্র ৳{due}। এর বেশি টাকা নেওয়া যাবে না।");

            
            var serial = (await db.Database.SqlQuery<long>(
                $"UPDATE branches SET \"LastSerial\" = \"LastSerial\" + 1 WHERE \"Id\" = {branch.Id} RETURNING \"LastSerial\" AS \"Value\"").ToListAsync())[0];
            if (serial > 9_999_999) throw new ApiException(422, "এই branch-এর receipt নম্বর শেষ হয়ে গেছে।");

            var pay = new Payment
            {
                StudentId = id, BranchId = branch.Id, Amount = r.Amount!.Value, ReceivedAt = receivedAt,
                ReceiptNo = $"{branch.Code:D3}{serial:D7}", IdempotencyKey = key
            };
            db.Payments.Add(pay);
            await db.SaveChangesAsync();
            await tx.CommitAsync();
            return Results.Created($"/payments/{pay.Id}", ToDto(pay, branch.Name));
        });

     
        app.MapPost("/payments/{id:guid}/reversal", async (Guid id, ReverseReq r, AppDb db) =>
        {
            var reason = (r.Reason ?? "").Trim();
            if (reason.Length is 0 or > 500) throw Bad("Reverse করার কারণ লিখুন (সর্বোচ্চ ৫০০ অক্ষর)।");
            var pay = await db.Payments.AsNoTracking().FirstOrDefaultAsync(p => p.Id == id) ?? throw NotFound("Payment পাওয়া যায়নি।");

            await using var tx = await db.Database.BeginTransactionAsync();
            await LockStudent(db, pay.StudentId);
            if (await db.Reversals.AnyAsync(x => x.PaymentId == id)) throw new ApiException(409, "এই payment আগেই reverse করা হয়েছে।");
            var rv = new Reversal { PaymentId = id, BranchId = pay.BranchId, Reason = reason, ReversedAt = DateTime.UtcNow };
            db.Reversals.Add(rv);
            await db.SaveChangesAsync();
            await tx.CommitAsync();
            return Results.Created($"/payments/{id}/reversal", new ReversalDto(rv.Id, rv.ReversedAt, rv.Reason));
        });


        app.MapGet("/branches/{id:guid}/collections", async (Guid id, string? date, AppDb db) =>
        {
            if (!DateOnly.TryParseExact(date, "yyyy-MM-dd", out var d) || d.Year < 2000)
                throw Bad("তারিখ YYYY-MM-DD ফরম্যাটে দিন।");
            var br = await db.Branches.AsNoTracking().FirstOrDefaultAsync(b => b.Id == id) ?? throw NotFound("Branch পাওয়া যায়নি।");
            var dayStart = DateTime.SpecifyKind(d.ToDateTime(TimeOnly.MinValue) - Bd, DateTimeKind.Utc);
            var dayEnd = dayStart.AddDays(1);

            var pays = await db.Payments.AsNoTracking()
                .Where(p => p.BranchId == id && p.ReceivedAt >= dayStart && p.ReceivedAt < dayEnd)
                .OrderBy(p => p.ReceiptNo)
                .Select(p => new CollectionLine(p.ReceiptNo, p.Student.Name, p.Amount, p.ReceivedAt, null)).ToListAsync();
            var revs = await db.Reversals.AsNoTracking()
                .Where(x => x.BranchId == id && x.ReversedAt >= dayStart && x.ReversedAt < dayEnd)
                .OrderBy(x => x.ReversedAt)
                .Select(x => new CollectionLine(x.Payment.ReceiptNo, x.Payment.Student.Name, x.Payment.Amount, x.ReversedAt, x.Reason)).ToListAsync();

            var pt = pays.Sum(x => x.Amount);
            var rt = revs.Sum(x => x.Amount);
            return Results.Ok(new CollectionReport(d.ToString("yyyy-MM-dd"), br.Name, pays.Count, pt, revs.Count, rt, pt - rt, pays, revs));
        });
    }
}