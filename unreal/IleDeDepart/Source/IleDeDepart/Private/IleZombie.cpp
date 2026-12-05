#include "IleZombie.h"
#include "IleDeDepart.h"
#include "IleJoueur.h"
#include "IleTerrain.h"
#include "AIController.h"
#include "Components/CapsuleComponent.h"
#include "Components/PoseableMeshComponent.h"
#include "GameFramework/CharacterMovementComponent.h"
#include "Kismet/GameplayStatics.h"

using namespace IleConst;

// Réglages : ZOMBIE et ZOMBIE_TYPES du jeu JS (js/zombies.js)
namespace
{
	constexpr int32 PvBase = 30;
	const float VitesseErrance = PxVersCm(28.f);
	const float VitessePoursuite = PxVersCm(92.f);
	constexpr float Repere = 6.5f * CaseCm;          // aggroRange
	constexpr float Abandon = 11.f * CaseCm;         // loseRange
	const float PorteeMorsure = PxVersCm(26.f) + 0.44f * CaseCm;   // attackRange (+ les deux capsules)
	constexpr float DelaiMorsure = 1.2f;             // attackCooldown
	constexpr int32 DegatsMorsure = 1;               // damage
	constexpr float DelaiRetour = 25.f;              // respawnDelay
	constexpr float DistanceApparition = 16.f * CaseCm;   // spawnMinDist

	struct FInfoType { float Pv; float Poursuite; const TCHAR* Nom; };
	const FInfoType& InfoType(ETypeZombie T)
	{
		static const FInfoType Table[] = {
			{ 1.0f, 1.0f, TEXT("le zombie") },
			{ 0.7f, 1.25f, TEXT("le coureur") },
			{ 1.6f, 0.7f, TEXT("le gonflé") },
			{ 0.8f, 1.1f, TEXT("le hurleur") },
			{ 2.5f, 0.9f, TEXT("le zombie en armure") },
		};
		return Table[static_cast<int32>(T)];
	}

	// ZOMBIE_TYPE_CYCLE
	const ETypeZombie Cycle[] = {
		ETypeZombie::Rodeur, ETypeZombie::Coureur, ETypeZombie::Rodeur, ETypeZombie::Gonfle, ETypeZombie::Rodeur,
		ETypeZombie::Armure, ETypeZombie::Rodeur, ETypeZombie::Hurleur, ETypeZombie::Coureur, ETypeZombie::Rodeur,
	};

	// zombieLifeFor : la même ancienne vie que chez l'hôte JS pour un même numéro
	FString VieDe(int32 Id, ETypeZombie Type)
	{
		const double H = static_cast<uint32>((static_cast<uint32>(Id) + 1u) * 2654435761u) / 4294967296.0;
		if (Type == ETypeZombie::Armure) return H < 0.5 ? TEXT("police") : TEXT("soldier");
		if (Type != ETypeZombie::Rodeur && Type != ETypeZombie::Coureur) return FString();
		if (H >= 0.6) return FString();
		static const TCHAR* Vies[] = { TEXT("postman"), TEXT("doctor"), TEXT("cook"), TEXT("worker"), TEXT("lumberjack") };
		return Vies[FMath::Min(4, static_cast<int32>(FMath::FloorToDouble(H / 0.6 * 5)))];
	}

	FString NomVie(const FString& Vie)
	{
		static const TMap<FString, FString> Noms = {
			{ TEXT("postman"), TEXT("le facteur zombie") }, { TEXT("doctor"), TEXT("le médecin zombie") },
			{ TEXT("cook"), TEXT("le cuisinier zombie") }, { TEXT("worker"), TEXT("l'ouvrier zombie") },
			{ TEXT("lumberjack"), TEXT("le bûcheron zombie") }, { TEXT("police"), TEXT("le policier zombie") },
			{ TEXT("soldier"), TEXT("le soldat zombie") },
		};
		const FString* N = Noms.Find(Vie);
		return N ? *N : FString();
	}

	// ZOMBIE_LOOKS (js/player.js)
	TArray<FString> ModelesPour(const FString& Vie, ETypeZombie Type)
	{
		if (!Vie.IsEmpty()) return { TEXT("zombie_") + Vie };
		switch (Type)
		{
		case ETypeZombie::Coureur: return { TEXT("zombie_run1"), TEXT("zombie_run2") };
		case ETypeZombie::Gonfle: return { TEXT("zombie_fat1"), TEXT("zombie_fat2") };
		case ETypeZombie::Hurleur: return { TEXT("zombie_scream1"), TEXT("zombie_scream2") };
		default: return { TEXT("zombie_r1"), TEXT("zombie_r2"), TEXT("zombie_r3"), TEXT("zombie_r4") };
		}
	}
}

AIleZombie::AIleZombie()
{
	AIControllerClass = AAIController::StaticClass();
	AutoPossessAI = EAutoPossessAI::PlacedInWorldOrSpawned;
	GetCharacterMovement()->MaxWalkSpeed = VitesseErrance;
	GetCharacterMovement()->RotationRate = FRotator(0, 360, 0);
}

void AIleZombie::Preparer(int32 InId, AIleTerrain* InTerrain)
{
	Id = InId;
	Terrain = InTerrain;
	Type = Cycle[Id % 10];
	Vie = VieDe(Id, Type);
	PvMax = Pv = FMath::RoundToInt(PvBase * InfoType(Type).Pv);
	const TArray<FString> Modeles = ModelesPour(Vie, Type);
	ChoisirModele(Modeles[FMath::RandRange(0, Modeles.Num() - 1)]);
	ErrerT = FMath::FRandRange(0.f, 3.f);
}

FString AIleZombie::NomAffiche() const
{
	return Vie.IsEmpty() ? FString(InfoType(Type).Nom) : NomVie(Vie);
}

void AIleZombie::Blesser(int32 Degats, AIleJoueur* Par)
{
	if (!bVivant) return;
	Pv -= Degats;
	Pulse = 0.15f;
	bPoursuit = true;   // on l'a frappé : il te poursuit
	if (Pv <= 0) Mourir(Par);
}

void AIleZombie::Mourir(AIleJoueur* Par)
{
	bVivant = false;
	Mort = 1.f;
	GetCharacterMovement()->StopMovementImmediately();
	GetCharacterMovement()->DisableMovement();
	SetActorEnableCollision(false);
	if (Par) Par->Gagner(TEXT("scrap"), FMath::RandRange(1, 2));   // ZOMBIE.drop
}

void AIleZombie::Reapparaitre()
{
	AIleTerrain* T = Terrain.Get();
	APawn* Joueur = UGameplayStatics::GetPlayerPawn(this, 0);
	if (!T || !T->Monde) return;
	const FIleMonde& M = *T->Monde;
	for (int32 Essai = 0; Essai < 200; Essai++)
	{
		const int32 X = FMath::RandRange(1, M.W - 2), Y = FMath::RandRange(1, M.H - 2);
		if (M.EstSolide(X, Y) || M.Objet(X, Y) != EObjet::Aucun) continue;
		const FVector P = T->PositionCase(X, Y) + FVector(0, 0, TailleCm * 0.5f + 5.f);
		if (Joueur && FVector::Dist2D(P, Joueur->GetActorLocation()) < DistanceApparition) continue;
		SetActorLocationAndRotation(P, FRotator(0, FMath::FRandRange(0.f, 360.f), 0), false, nullptr, ETeleportType::TeleportPhysics);
		break;
	}
	Pv = PvMax;
	bVivant = true;
	bPoursuit = false;
	SetActorHiddenInGame(false);
	SetActorEnableCollision(true);
	GetCharacterMovement()->SetMovementMode(MOVE_Walking);
}

void AIleZombie::Errer(float DeltaSeconds)
{
	ErrerT -= DeltaSeconds;
	if (ErrerT <= 0.f)
	{
		ErrerT = FMath::FRandRange(2.f, 5.f);
		DirErrance = FMath::FRand() < 0.35f ? FVector::ZeroVector   // parfois il s'arrête
			: FRotator(0, FMath::FRandRange(0.f, 360.f), 0).Vector();
	}
	GetCharacterMovement()->MaxWalkSpeed = VitesseErrance;
	if (!DirErrance.IsZero()) AddMovementInput(DirErrance);
}

void AIleZombie::Tick(float DeltaSeconds)
{
	Super::Tick(DeltaSeconds);

	if (!bVivant)
	{
		if (Mort > 0.f)
		{
			// Chute vers l'avant, en pivotant sur les pieds
			Mort -= DeltaSeconds;
			const float K = 1.f - FMath::Max(0.f, Mort);
			const float Demi = TailleCm * 0.5f;
			const FVector Pieds = GetActorLocation() - GetActorUpVector() * Demi;
			const FRotator Rot(-90.f * FMath::Min(1.f, K * 2.f), GetActorRotation().Yaw, 0);
			SetActorLocationAndRotation(Pieds + Rot.RotateVector(FVector(0, 0, Demi)), Rot);
			if (Mort <= 0.f)
			{
				SetActorHiddenInGame(true);
				Retour = DelaiRetour;
			}
		}
		else if ((Retour -= DeltaSeconds) <= 0.f)
		{
			Reapparaitre();
		}
		return;
	}

	Recharge = FMath::Max(0.f, Recharge - DeltaSeconds);
	AttaqueT = FMath::Max(0.f, AttaqueT - DeltaSeconds);
	Pulse = FMath::Max(0.f, Pulse - DeltaSeconds);

	AIleJoueur* Joueur = Cast<AIleJoueur>(UGameplayStatics::GetPlayerPawn(this, 0));
	if (Joueur)
	{
		const FVector Vers = Joueur->GetActorLocation() - GetActorLocation();
		const float D = Vers.Size2D();
		if (D < Repere) bPoursuit = true;
		else if (D > Abandon) bPoursuit = false;

		if (bPoursuit)
		{
			GetCharacterMovement()->MaxWalkSpeed = VitessePoursuite * InfoType(Type).Poursuite;
			if (D > PorteeMorsure)
			{
				AddMovementInput(Vers.GetSafeNormal2D());
			}
			else
			{
				SetActorRotation(FRotator(0, Vers.Rotation().Yaw, 0));
				if (Recharge <= 0.f)
				{
					Recharge = DelaiMorsure;
					AttaqueT = 0.3f;
					Joueur->Blesser(DegatsMorsure);
				}
			}
		}
		else
		{
			Errer(DeltaSeconds);
		}
	}

	// Animation : bras tendus, démarche lente et bancale, élan quand il mord
	FPoseHumain Pose = PoseMarche(DeltaSeconds, 12.f);
	const float S = FMath::Sin(TempsMarche * 7.f);
	const float Elan = AttaqueT > 0.f ? FMath::Sin(AttaqueT / 0.3f * PI) * 0.6f : 0.f;
	Pose.BrasG = -1.35f + S * 0.15f - Elan;
	Pose.BrasD = -1.45f - S * 0.15f - Elan;
	Pose.Roulis = FMath::Sin(TempsMarche * 3.5f) * 0.08f;
	Anim.Appliquer(Pose);
	Corps->SetRelativeScale3D(FVector(IleModeles::EchelleHumain * (1.f + Pulse * 0.8f)));
}
