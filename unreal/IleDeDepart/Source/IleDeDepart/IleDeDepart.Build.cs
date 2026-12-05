using UnrealBuildTool;

public class IleDeDepart : ModuleRules
{
	public IleDeDepart(ReadOnlyTargetRules Target) : base(Target)
	{
		PCHUsage = PCHUsageMode.UseExplicitOrSharedPCHs;

		PublicDependencyModuleNames.AddRange(new string[]
		{
			"Core", "CoreUObject", "Engine", "InputCore",
			"EnhancedInput",            // touches (actions créées en C++, voir IleJoueur.cpp)
			"ProceduralMeshComponent",  // sol de l'île (IleTerrain.cpp)
			"AIModule",                 // contrôleur des zombies
		});
	}
}
