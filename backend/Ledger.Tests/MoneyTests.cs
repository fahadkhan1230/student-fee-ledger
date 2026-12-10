using Ledger;
using Xunit;

public class MoneyTests
{
    [Theory]
    [InlineData(875, 10, 88)]      // 87.5 -> 88 (exact .5 rounds up)
    [InlineData(1000, 15, 150)]
    [InlineData(333, 33.33, 111)]  // 110.9889 -> 111
    [InlineData(1, 50, 1)]         // 0.5 -> 1
    [InlineData(1000, 0, 0)]
    [InlineData(1000, 100, 1000)]
    [InlineData(10001, 0.05, 5)]   // 5.0005 -> 5
    public void Discount_rounds_half_up(int fee, double pct, int expected)
        => Assert.Equal(expected, Money.Discount(fee, (decimal)pct));

    [Theory]
    [InlineData("01712345678", "01712345678")]
    [InlineData("+8801712-345678", "01712345678")]
    [InlineData("8801712 345678", "01712345678")]
    public void Mobile_is_normalised(string input, string expected)
        => Assert.Equal(expected, Money.NormalizeMobile(input));

    [Theory]
    [InlineData("12345")]
    [InlineData("")]
    [InlineData("0212345678901")]
    public void Bad_mobile_is_rejected(string input) => Assert.Null(Money.NormalizeMobile(input));
}
