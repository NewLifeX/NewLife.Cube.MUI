using System.ComponentModel;
using NewLife.Configuration;
using XCode.Configuration;

namespace NewLife.Cube;

/// <summary>MUI skin settings</summary>
/// <remarks>Source text is English; translations live in Locales/*.yml and are resolved per request language.</remarks>
[DisplayName("MUI skin settings")]
[Description("MUI skin specific settings, stored in the parameter dictionary")]
[Config("MUI")]
public class MUISetting : Config<MUISetting>
{
    /// <summary>Point to the parameter dictionary table</summary>
    static MUISetting() => Provider = new DbConfigProvider { UserId = 0, Category = "MUI" };

    /// <summary>Default theme. light - light mode; dark - dark mode; system - follow the browser preference</summary>
    [Description("Default theme. light - light mode; dark - dark mode; system - follow the browser preference")]
    [Category("Appearance")]
    public String DefaultTheme { get; set; } = "system";
}
