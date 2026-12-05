#include "IleModeJeu.h"
#include "IleDeDepart.h"
#include "IleHUD.h"
#include "IleHumain.h"
#include "IleJoueur.h"
#include "IleTerrain.h"
#include "IleZombie.h"
#include "Components/DirectionalLightComponent.h"
#include "Components/ExponentialHeightFogComponent.h"
#include "Components/SkyAtmosphereComponent.h"
#include "Components/SkyLightComponent.h"
#include "Engine/DirectionalLight.h"
#include "Engine/ExponentialHeightFog.h"
#include "Engine/SkyLight.h"
#include "Engine/World.h"

using namespace IleConst;

AIleModeJeu::AIleModeJeu()
{
	DefaultPawnClass = AIleJoueur::StaticClass();
	HUDClass = AIleHUD::StaticClass();
}

// L'île doit exister avant le joueur : elle est créée à sa première apparition
void AIleModeJeu::CreerIle()
{
	if (Terrain) return;
	Monde = MakeShared<FIleMonde>(Largeur, Hauteur, Graine);

	// Départ : la case d'herbe libre la plus proche du centre, dégagée comme la base du jeu JS
	float Meilleur = TNumericLimits<float>::Max();
	for (int32 Y = RayonDepart + 2; Y < Monde->H - RayonDepart - 2; Y++)
		for (int32 X = RayonDepart + 2; X < Monde->W - RayonDepart - 2; X++)
		{
			if (Monde->Tuile(X, Y) != ETuile::Herbe) continue;
			const float D = FVector2D(X - Monde->W / 2, Y - Monde->H / 2).Size();
			if (D < Meilleur) { Meilleur = D; CaseDepart = FIntPoint(X, Y); }
		}
	Monde->Degager(CaseDepart.X, CaseDepart.Y, RayonDepart);

	FActorSpawnParameters P;
	P.Name = TEXT("Ile");
	Terrain = GetWorld()->SpawnActor<AIleTerrain>(AIleTerrain::StaticClass(), FTransform::Identity, P);
	Terrain->Construire(Monde);
}

void AIleModeJeu::RestartPlayer(AController* NewPlayer)
{
	CreerIle();
	const FVector Depart = Terrain->PositionCase(CaseDepart.X, CaseDepart.Y) + FVector(0, 0, AIleHumain::TailleCm * 0.5f + 20.f);
	RestartPlayerAtTransform(NewPlayer, FTransform(FRotator::ZeroRotator, Depart));
	if (AIleJoueur* J = Cast<AIleJoueur>(NewPlayer ? NewPlayer->GetPawn() : nullptr)) J->PointDeDepart = Depart;
}

void AIleModeJeu::StartPlay()
{
	CreerIle();
	CreerAmbiance();
	Super::StartPlay();
	CreerZombies();
}

// Ambiance de l'île (js/atmosphere.js) : soleil bas orangé, lumière du ciel, brume de cendres
void AIleModeJeu::CreerAmbiance()
{
	UWorld* W = GetWorld();

	ADirectionalLight* Soleil = W->SpawnActor<ADirectionalLight>(FVector::ZeroVector, FRotator(-16.f, 35.f, 0.f));
	if (UDirectionalLightComponent* L = Cast<UDirectionalLightComponent>(Soleil->GetLightComponent()))
	{
		L->SetMobility(EComponentMobility::Movable);
		L->SetIntensity(7.f);
		L->SetLightColor(FLinearColor(FColor(255, 176, 103)));   // sunColor #ffb067
		L->SetAtmosphereSunLight(true);
	}

	W->SpawnActor<ASkyAtmosphere>(FVector::ZeroVector, FRotator::ZeroRotator);

	ASkyLight* Ciel = W->SpawnActor<ASkyLight>(FVector::ZeroVector, FRotator::ZeroRotator);
	if (USkyLightComponent* L = Ciel->GetLightComponent())
	{
		L->SetMobility(EComponentMobility::Movable);
		L->bRealTimeCapture = true;
		L->SetIntensity(1.2f);
		L->SetLightColor(FLinearColor(FColor(217, 164, 110)));   // hemiSky #d9a46e
		L->RecaptureSky();
	}

	AExponentialHeightFog* Brume = W->SpawnActor<AExponentialHeightFog>(FVector::ZeroVector, FRotator::ZeroRotator);
	if (UExponentialHeightFogComponent* F = Brume->GetComponent())
	{
		F->SetFogInscatteringColor(FLinearColor(FColor(154, 122, 92)));   // sky #9a7a5c
		F->SetFogDensity(0.03f);
		F->SetFogHeightFalloff(0.05f);
		F->SetStartDistance(14.f * CaseCm);                               // fogNear
	}
}

void AIleModeJeu::CreerZombies()
{
	FActorSpawnParameters P;
	P.SpawnCollisionHandlingOverride = ESpawnActorCollisionHandlingMethod::AdjustIfPossibleButAlwaysSpawn;
	const FVector Depart = Terrain->PositionCase(CaseDepart.X, CaseDepart.Y);
	int32 Crees = 0;
	for (int32 Essai = 0; Essai < 5000 && Crees < NombreZombies; Essai++)
	{
		const int32 X = FMath::RandRange(1, Monde->W - 2), Y = FMath::RandRange(1, Monde->H - 2);
		if (Monde->EstSolide(X, Y) || Monde->Objet(X, Y) != EObjet::Aucun) continue;
		const FVector Pos = Terrain->PositionCase(X, Y);
		if (FVector::Dist2D(Pos, Depart) < 16.f * CaseCm) continue;   // ZOMBIE.spawnMinDist
		AIleZombie* Z = GetWorld()->SpawnActor<AIleZombie>(AIleZombie::StaticClass(),
			Pos + FVector(0, 0, AIleHumain::TailleCm * 0.5f + 5.f), FRotator(0, FMath::FRandRange(0.f, 360.f), 0), P);
		if (!Z) continue;
		Z->Preparer(Crees, Terrain);
		Crees++;
	}
	UE_LOG(LogIle, Log, TEXT("%d zombies sur l'île"), Crees);
}
