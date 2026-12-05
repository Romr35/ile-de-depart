#include "IleHumain.h"
#include "IleDeDepart.h"
#include "Components/CapsuleComponent.h"
#include "Components/PoseableMeshComponent.h"
#include "Components/StaticMeshComponent.h"
#include "Engine/SkeletalMesh.h"
#include "GameFramework/CharacterMovementComponent.h"

AIleHumain::AIleHumain()
{
	PrimaryActorTick.bCanEverTick = true;

	const float DemiHauteur = TailleCm * 0.5f;
	GetCapsuleComponent()->InitCapsuleSize(0.22f * IleConst::CaseCm, DemiHauteur);
	GetMesh()->SetVisibility(false);   // le maillage animé est Corps (os posés par code)

	Corps = CreateDefaultSubobject<UPoseableMeshComponent>(TEXT("Corps"));
	Corps->SetupAttachment(GetCapsuleComponent());
	Corps->SetRelativeLocation(FVector(0, 0, -DemiHauteur));
	Corps->SetCollisionEnabled(ECollisionEnabled::NoCollision);

	Remplacant = CreateDefaultSubobject<UStaticMeshComponent>(TEXT("Remplacant"));
	Remplacant->SetupAttachment(GetCapsuleComponent());
	Remplacant->SetCollisionEnabled(ECollisionEnabled::NoCollision);
	Remplacant->SetRelativeScale3D(FVector(0.4f, 0.4f, TailleCm / 100.f));
	if (UStaticMesh* Cyl = IleModeles::Cylindre()) Remplacant->SetStaticMesh(Cyl);

	UCharacterMovementComponent* Mvt = GetCharacterMovement();
	Mvt->bOrientRotationToMovement = true;
	Mvt->RotationRate = FRotator(0, 900, 0);
	Mvt->MaxStepHeight = 0.4f * IleConst::CaseCm;
	Mvt->SetWalkableFloorAngle(55.f);
	bUseControllerRotationYaw = false;
}

void AIleHumain::ChoisirModele(const FString& Nom)
{
	USkeletalMesh* Modele = IleModeles::Squelette(Nom);
	if (!Modele)
	{
		UE_LOG(LogIle, Warning, TEXT("Modèle %s pas encore importé : cylindre à la place"), *Nom);
		Corps->SetVisibility(false);
		Remplacant->SetVisibility(true);
		return;
	}
	Corps->SetSkinnedAssetAndUpdate(Modele, true);
	Corps->SetRelativeScale3D(FVector(IleModeles::EchelleHumain));
	const float Lacet = Anim.Init(Corps);
	Corps->SetRelativeRotation(FRotator(0, Lacet, 0));
	Corps->SetVisibility(true);
	Remplacant->SetVisibility(false);
}

bool AIleHumain::Bouge() const
{
	return GetVelocity().SizeSquared2D() > 100.f;
}

FPoseHumain AIleHumain::PoseMarche(float DeltaSeconds, float Frequence)
{
	FPoseHumain P;
	if (Bouge()) TempsMarche += DeltaSeconds;
	const float S = Bouge() ? FMath::Sin(TempsMarche * Frequence) : 0.f;
	P.JambeG = S * 0.7f;
	P.JambeD = -S * 0.7f;
	P.BrasG = -S * 0.6f;
	P.BrasD = S * 0.6f;
	P.Rebond = Bouge() ? FMath::Abs(S) * 0.04f : 0.f;
	return P;
}
