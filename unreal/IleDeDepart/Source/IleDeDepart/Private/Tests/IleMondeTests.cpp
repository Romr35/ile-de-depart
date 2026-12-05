// Tests : l'île générée en C++ doit être exactement celle du jeu JS (graine 1337, 160 x 120).
// Valeurs de référence calculées avec js/world.js (node) le 2026-12-05.
// Lancer : UnrealEditor-Cmd IleDeDepart.uproject -ExecCmds="Automation RunTest Ile;Quit" -unattended -nullrhi
#include "Misc/AutomationTest.h"
#include "IleMonde.h"

#if WITH_DEV_AUTOMATION_TESTS

IMPLEMENT_SIMPLE_AUTOMATION_TEST(FIleHasardTest, "Ile.Monde.Hasard",
	EAutomationTestFlags::EditorContext | EAutomationTestFlags::ProductFilter)

bool FIleHasardTest::RunTest(const FString& Parameters)
{
	TestEqual(TEXT("hash2(3, 5, 1337)"), IleHasard::Hash2(3, 5, 1337), 0.141510436, 1e-8);
	TestEqual(TEXT("fbm(1.3, 2.7, 42, 5)"), IleHasard::Fbm(1.3, 2.7, 42, 5), 0.478932649, 1e-8);
	IleHasard::FMulberry32 Rng(1337 + 555);
	TestEqual(TEXT("mulberry32 n°1"), Rng.Suivant(), 0.720206231, 1e-8);
	TestEqual(TEXT("mulberry32 n°2"), Rng.Suivant(), 0.527796724, 1e-8);
	return true;
}

IMPLEMENT_SIMPLE_AUTOMATION_TEST(FIleGenerationTest, "Ile.Monde.Generation",
	EAutomationTestFlags::EditorContext | EAutomationTestFlags::ProductFilter)

bool FIleGenerationTest::RunTest(const FString& Parameters)
{
	const FIleMonde M(160, 120, 1337);

	const int32 TuilesJs[] = { 6340, 2491, 915, 5236, 3277, 779, 162, 0, 0, 0 };
	const int32 ObjetsJs[] = { 17067, 1371, 240, 35, 210, 81, 33, 20, 8, 89, 21, 0, 0, 0, 0, 0, 0, 0, 25 };
	int32 Tuiles[10] = {}, Objets[19] = {};
	uint32 Empreinte = 0;
	for (int32 I = 0; I < M.Tuiles.Num(); I++)
	{
		Tuiles[M.Tuiles[I]]++;
		Objets[M.Objets[I]]++;
		Empreinte = Empreinte * 31u + M.Objets[I] * 7u + M.Tuiles[I];
	}
	for (int32 T = 0; T < 10; T++) TestEqual(FString::Printf(TEXT("cases de type %d"), T), Tuiles[T], TuilesJs[T]);
	for (int32 O = 0; O < 19; O++) TestEqual(FString::Printf(TEXT("objets de type %d"), O), Objets[O], ObjetsJs[O]);
	TestEqual(TEXT("empreinte case par case"), Empreinte, 1682325954u);

	TestEqual(TEXT("coin (80, 60)"), M.Coins[60 * 161 + 80], 3.463524f, 1e-4f);
	TestEqual(TEXT("hauteur en (2600, 1950) px"), M.HauteurEn(2600.f / 32.f, 1950.f / 32.f), 3.398076f, 1e-4f);
	return true;
}

#endif
