#include "IleModeles.h"
#include "IleDeDepart.h"
#include "Components/PoseableMeshComponent.h"
#include "Engine/SkeletalMesh.h"
#include "Engine/StaticMesh.h"
#include "Materials/MaterialInterface.h"

namespace
{
	template <typename T>
	T* Charger(const FString& Chemin)
	{
		return LoadObject<T>(nullptr, *Chemin, nullptr, LOAD_NoWarn | LOAD_Quiet);
	}

	const FName OsJambeG(TEXT("legL")), OsJambeD(TEXT("legR"));
	const FName OsBrasG(TEXT("armL")), OsBrasD(TEXT("armR"));
	const FName OsCorps(TEXT("body"));
}

namespace IleModeles
{
	UStaticMesh* Statique(const FString& Nom)
	{
		return Charger<UStaticMesh>(FString::Printf(TEXT("/Game/Modeles/%s/%s.%s"), *Nom, *Nom, *Nom));
	}

	USkeletalMesh* Squelette(const FString& Nom)
	{
		return Charger<USkeletalMesh>(FString::Printf(TEXT("/Game/Modeles/%s/%s.%s"), *Nom, *Nom, *Nom));
	}

	UMaterialInterface* Materiau(const FString& Nom)
	{
		return Charger<UMaterialInterface>(FString::Printf(TEXT("/Game/Materiaux/%s.%s"), *Nom, *Nom));
	}

	UStaticMesh* Cube() { return Charger<UStaticMesh>(TEXT("/Engine/BasicShapes/Cube.Cube")); }
	UStaticMesh* Cylindre() { return Charger<UStaticMesh>(TEXT("/Engine/BasicShapes/Cylinder.Cylinder")); }
	UStaticMesh* Plan() { return Charger<UStaticMesh>(TEXT("/Engine/BasicShapes/Plane.Plane")); }
}

float FIleAnimHumain::Init(UPoseableMeshComponent* InCorps)
{
	Corps = InCorps;
	bPret = false;
	if (!InCorps || InCorps->GetBoneIndex(OsJambeG) == INDEX_NONE || InCorps->GetBoneIndex(OsJambeD) == INDEX_NONE)
	{
		UE_LOG(LogIle, Warning, TEXT("Squelette sans os legL/legR : pas d'animation"));
		return 0.f;
	}
	for (const FName& Os : { OsJambeG, OsJambeD, OsBrasG, OsBrasD, OsCorps })
	{
		if (InCorps->GetBoneIndex(Os) != INDEX_NONE)
			ReposRot.Add(Os, InCorps->GetBoneTransformByName(Os, EBoneSpaces::ComponentSpace).GetRotation());
	}
	if (InCorps->GetBoneIndex(OsCorps) != INDEX_NONE)
		ReposCorps = InCorps->GetBoneLocationByName(OsCorps, EBoneSpaces::ComponentSpace);

	// La jambe gauche est à gauche du personnage : on en déduit l'avant (l'import peut tourner les axes)
	const FVector Haut = FVector::UpVector;
	FVector Gauche = InCorps->GetBoneLocationByName(OsJambeG, EBoneSpaces::ComponentSpace)
		- InCorps->GetBoneLocationByName(OsJambeD, EBoneSpaces::ComponentSpace);
	Gauche.Z = 0;
	if (!Gauche.Normalize()) Gauche = FVector::LeftVector;
	AxeAvant = FVector::CrossProduct(-Gauche, Haut).GetSafeNormal();   // repère main gauche d'Unreal : droite x haut = avant
	AxeLateral = Gauche;
	// Sens : une rotation positive doit envoyer une jambe (vers le bas) vers l'arrière
	if (FVector::DotProduct(FQuat(AxeLateral, 0.5f).RotateVector(-Haut), AxeAvant) > 0) AxeLateral = -AxeLateral;

	bPret = true;
	// Lacet qui amène l'avant du modèle sur +X (l'avant de l'acteur)
	return -FMath::RadiansToDegrees(FMath::Atan2(AxeAvant.Y, AxeAvant.X));
}

void FIleAnimHumain::Appliquer(const FPoseHumain& Pose)
{
	UPoseableMeshComponent* C = Corps.Get();
	if (!bPret || !C) return;

	if (const FQuat* R = ReposRot.Find(OsCorps))
	{
		C->SetBoneLocationByName(OsCorps, ReposCorps + FVector::UpVector * Pose.Rebond * 100.f, EBoneSpaces::ComponentSpace);
		C->SetBoneRotationByName(OsCorps, (FQuat(AxeAvant, Pose.Roulis) * *R).Rotator(), EBoneSpaces::ComponentSpace);
	}
	auto Tourner = [&](const FName& Os, float Angle)
	{
		if (const FQuat* R = ReposRot.Find(Os))
			C->SetBoneRotationByName(Os, (FQuat(AxeLateral, Angle) * *R).Rotator(), EBoneSpaces::ComponentSpace);
	};
	Tourner(OsJambeG, Pose.JambeG);
	Tourner(OsJambeD, Pose.JambeD);
	Tourner(OsBrasG, Pose.BrasG);
	Tourner(OsBrasD, Pose.BrasD);
}
