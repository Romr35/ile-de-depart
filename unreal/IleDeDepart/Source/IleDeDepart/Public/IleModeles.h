// ============================================================
//  Modèles 3D du jeu (les mêmes glb que la version JS, importés par
//  Scripts/importer_modeles.py dans /Game/Modeles/<nom>/<nom>) et
//  animation procédurale des humains (portage de Player.syncModel).
// ============================================================
#pragma once

#include "CoreMinimal.h"
#include "IleMonde.h"

class UStaticMesh;
class USkeletalMesh;
class UPoseableMeshComponent;
class UMaterialInterface;

namespace IleModeles
{
	// Les glb comptent en cases (1 unité = 1 case), Unreal les importe à 1 unité = 1 m
	constexpr float Echelle = IleConst::CaseCm / 100.f;
	// Humains : HUMAN_SCALE (0,74) x 0,9 dans le jeu JS
	constexpr float EchelleHumain = Echelle * 0.74f * 0.9f;

	// nullptr si le modèle n'a pas encore été importé (le jeu dessine alors une forme simple)
	ILEDEDEPART_API UStaticMesh* Statique(const FString& Nom);
	ILEDEDEPART_API USkeletalMesh* Squelette(const FString& Nom);
	ILEDEDEPART_API UMaterialInterface* Materiau(const FString& Nom);

	// Formes du moteur (remplaçants)
	ILEDEDEPART_API UStaticMesh* Cube();
	ILEDEDEPART_API UStaticMesh* Cylindre();
	ILEDEDEPART_API UStaticMesh* Plan();
}

// Pose d'un humain à une image donnée (angles en radians, comme le jeu JS :
// rotation > 0 = vers l'arrière, < 0 = vers l'avant)
struct FPoseHumain
{
	float JambeG = 0, JambeD = 0;
	float BrasG = 0, BrasD = 0;
	float Rebond = 0;         // montée du corps (en cases)
	float Roulis = 0;         // démarche bancale des zombies (autour de l'axe avant)
};

// Anime un squelette importé (os legL, legR, armL, armR, body) sans Animation Blueprint :
// les axes sont trouvés tout seuls à partir de la place des jambes.
struct ILEDEDEPART_API FIleAnimHumain
{
	// Prépare l'animation ; renvoie le lacet (degrés) à donner au maillage pour qu'il regarde vers +X
	float Init(UPoseableMeshComponent* InCorps);
	void Appliquer(const FPoseHumain& Pose);
	bool EstPret() const { return bPret; }

private:
	TWeakObjectPtr<UPoseableMeshComponent> Corps;
	TMap<FName, FQuat> ReposRot;     // rotations de repos (espace du composant)
	FVector ReposCorps = FVector::ZeroVector;
	FVector AxeLateral = FVector::ForwardVector;   // rotation > 0 => vers l'arrière
	FVector AxeAvant = FVector::ForwardVector;
	bool bPret = false;
};
