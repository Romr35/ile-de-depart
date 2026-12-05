using UnrealBuildTool;

public class IleDeDepartTarget : TargetRules
{
	public IleDeDepartTarget(TargetInfo Target) : base(Target)
	{
		Type = TargetType.Game;
		DefaultBuildSettings = BuildSettingsVersion.Latest;
		IncludeOrderVersion = EngineIncludeOrderVersion.Latest;
		ExtraModuleNames.Add("IleDeDepart");
	}
}
