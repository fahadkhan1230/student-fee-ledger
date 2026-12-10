using Microsoft.EntityFrameworkCore;
namespace Ledger;

public static class Money
{
    
    public static int Discount(int totalFee, decimal pct) =>
        (int)Math.Round(totalFee * pct / 100m, 0, MidpointRounding.AwayFromZero);

    public static string? NormalizeMobile(string? raw)
    {
        var s = new string((raw ?? "").Where(char.IsDigit).ToArray());
        if (s.StartsWith("880")) s = "0" + s[3..];
        return System.Text.RegularExpressions.Regex.IsMatch(s, @"^01[3-9]\d{8}$") ? s : null;
    }
}

public class Branch
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public int Code { get; set; }            // 1..999 -> first 3 digits of every receipt
    public string Name { get; set; } = "";
    public long LastSerial { get; set; }     // gap-free receipt counter, bumped inside the payment transaction
}

public class TrainingProgram
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public string Name { get; set; } = "";
    public List<Course> Courses { get; set; } = new();
}

public class Course
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid ProgramId { get; set; }
    public string Name { get; set; } = "";
    public int Fee { get; set; }
}

public class Student
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid BranchId { get; set; }
    public Branch Branch { get; set; } = null!;
    public Guid ProgramId { get; set; }
    public TrainingProgram Program { get; set; } = null!;
    public string Name { get; set; } = "";
    public string Mobile { get; set; } = "";
    public decimal DiscountPercent { get; set; }
    public int TotalFee { get; set; }        // snapshot at admission, never recalculated
    public int TotalDiscount { get; set; }
    public int TotalPayable { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public List<EnrolledCourse> Courses { get; set; } = new();
}

public class EnrolledCourse
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid StudentId { get; set; }
    public Guid CourseId { get; set; }
    public string CourseName { get; set; } = "";
    public int Fee { get; set; }             // fee snapshot
}

public class Payment
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid StudentId { get; set; }
    public Student Student { get; set; } = null!;
    public Guid BranchId { get; set; }
    public Branch Branch { get; set; } = null!;
    public int Amount { get; set; }
    public string ReceiptNo { get; set; } = "";
    public DateTime ReceivedAt { get; set; }  // UTC
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public string? IdempotencyKey { get; set; }
    public Reversal? Reversal { get; set; }
}

public class Reversal
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid PaymentId { get; set; }
    public Payment Payment { get; set; } = null!;
    public Guid BranchId { get; set; }       // branch of the ORIGINAL payment
    public string Reason { get; set; } = "";
    public DateTime ReversedAt { get; set; } // UTC
}

public class AppDb(DbContextOptions<AppDb> options) : DbContext(options)
{
    public DbSet<Branch> Branches => Set<Branch>();
    public DbSet<TrainingProgram> Programs => Set<TrainingProgram>();
    public DbSet<Course> Courses => Set<Course>();
    public DbSet<Student> Students => Set<Student>();
    public DbSet<Payment> Payments => Set<Payment>();
    public DbSet<Reversal> Reversals => Set<Reversal>();

    protected override void OnModelCreating(ModelBuilder b)
    {
        b.Entity<Branch>(e =>
        {
            e.ToTable("branches");
            e.Property(x => x.Name).HasMaxLength(100);
            e.HasIndex(x => x.Code).IsUnique();
            e.HasIndex(x => x.Name).IsUnique();
        });
        b.Entity<TrainingProgram>(e =>
        {
            e.ToTable("programs");
            e.Property(x => x.Name).HasMaxLength(150);
            e.HasIndex(x => x.Name).IsUnique();
            e.HasMany(x => x.Courses).WithOne().HasForeignKey(c => c.ProgramId);
        });
        b.Entity<Course>(e =>
        {
            e.ToTable("courses", t => t.HasCheckConstraint("ck_course_fee", "\"Fee\" > 0"));
            e.Property(x => x.Name).HasMaxLength(150);
        });
        b.Entity<Student>(e =>
        {
            e.ToTable("students");
            e.Property(x => x.Name).HasMaxLength(100);
            e.Property(x => x.Mobile).HasMaxLength(11);
            e.Property(x => x.DiscountPercent).HasPrecision(5, 2);
            e.HasIndex(x => new { x.Mobile, x.ProgramId }).IsUnique();
            e.HasIndex(x => x.BranchId);
            e.HasMany(x => x.Courses).WithOne().HasForeignKey(c => c.StudentId);
        });
        b.Entity<EnrolledCourse>().ToTable("enrolled_courses");
        b.Entity<Payment>(e =>
        {
            e.ToTable("payments", t => t.HasCheckConstraint("ck_payment_amount", "\"Amount\" > 0"));
            e.Property(x => x.ReceiptNo).HasMaxLength(10).IsFixedLength();
            e.Property(x => x.IdempotencyKey).HasMaxLength(64);
            e.HasIndex(x => x.ReceiptNo).IsUnique();
            e.HasIndex(x => x.IdempotencyKey).IsUnique();
            e.HasIndex(x => new { x.BranchId, x.ReceivedAt });
            e.HasIndex(x => x.StudentId);
            e.HasOne(x => x.Reversal).WithOne(r => r.Payment).HasForeignKey<Reversal>(r => r.PaymentId);
        });
        b.Entity<Reversal>(e =>
        {
            e.ToTable("reversals");
            e.Property(x => x.Reason).HasMaxLength(500);
            e.HasIndex(x => new { x.BranchId, x.ReversedAt });
        });
    }
}
