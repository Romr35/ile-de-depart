// ============================================================
//  Le monde (logique) : génération de l'île, relief, cases et objets.
//  Portage fidèle de js/world.js et js/utils.js : même graine => même île,
//  case par case (vérifié par Private/Tests/IleMondeTests.cpp).
//  Pas d'UObject ici : du C++ simple, testable sans monde Unreal.
//
//  Unités : la logique du jeu JS compte en « pixels » (1 case = 32 px).
//  Dans Unreal, 1 case = IleConst::CaseCm centimètres, la hauteur aussi.
// ============================================================
#pragma once

#include "CoreMinimal.h"

namespace IleConst
{
	constexpr float PixelsParCase = 32.f;     // CONFIG.TILE du jeu JS
	constexpr float CaseCm = 200.f;           // taille d'une case dans Unreal (un humain fait ~0,83 case)
	constexpr int32 Largeur = 160;            // CONFIG.MAP_W
	constexpr int32 Hauteur = 120;            // CONFIG.MAP_H
	constexpr int32 Graine = 1337;            // CONFIG.SEED

	// Pixels du jeu JS -> centimètres (vitesses, portées...)
	constexpr float PxVersCm(float Px) { return Px / PixelsParCase * CaseCm; }
}

// Types de cases (les numéros sont ceux du jeu JS)
enum class ETuile : uint8
{
	EauProfonde = 0, Eau, Sable, Herbe, Foret, Gravats, Montagne, Asphalte, Trottoir, Prairie,
	Nombre
};

// Objets posés sur les cases (numéros du jeu JS : ils sont dans les sauvegardes)
enum class EObjet : uint8
{
	Aucun = 0, Arbre = 1, Debris = 2, Epave = 3, Ruine = 4, Rocher = 5, Fer = 6, Argent = 7, Or = 8,
	Buisson = 9, CoffreFort = 10, Sapin = 11, Voiture = 12, Barricade = 13, Benne = 14, GrosRocher = 15,
	Roseaux = 16, Tronc = 17, Cuivre = 18,
	Nombre
};

struct FInfoTuile
{
	const TCHAR* Nom;
	FColor Couleur;
	bool bSolide;
};

struct FInfoObjet
{
	const TCHAR* Nom;
	int32 Pv;
	const TCHAR* Ressource;     // ressource donnée (clé du jeu JS : wood, scrap...)
	int32 Min, Max;
	const TCHAR* Modele;        // nom du modèle 3D (assets/models/<nom>.glb)
	float Rayon;                // rayon de collision (en cases)
};

ILEDEDEPART_API const FInfoTuile& InfoTuile(ETuile T);
ILEDEDEPART_API const FInfoObjet& InfoObjet(EObjet O);
ILEDEDEPART_API FText NomRessource(const FString& Cle);

// Hasard déterministe, identique bit à bit au jeu JS (Math.imul, >>>)
namespace IleHasard
{
	ILEDEDEPART_API double Hash2(int32 X, int32 Y, int32 Graine);
	ILEDEDEPART_API double BruitValeur(double X, double Y, int32 Graine);
	ILEDEDEPART_API double Fbm(double X, double Y, int32 Graine, int32 Octaves = 4);

	struct ILEDEDEPART_API FMulberry32
	{
		uint32 A;
		explicit FMulberry32(int32 Graine) : A(static_cast<uint32>(Graine)) {}
		double Suivant();
	};
}

// Hauteur 3D (en cases) à partir de l'altitude du bruit (0..1)
ILEDEDEPART_API double HauteurDepuisAltitude(double E);

class ILEDEDEPART_API FIleMonde
{
public:
	FIleMonde(int32 InW = IleConst::Largeur, int32 InH = IleConst::Hauteur, int32 InGraine = IleConst::Graine);

	int32 W, H, Graine;
	TArray<uint8> Tuiles;       // ETuile par case
	TArray<float> Altitude;     // 0..1 par case (Float32Array dans le JS)
	TArray<float> Coins;        // hauteur 3D (en cases) aux (W+1) x (H+1) coins
	TArray<uint8> Objets;       // EObjet par case
	TArray<uint8> ObjetPv;
	TArray<float> Detail;       // valeur aléatoire fixe par case (variations)

	int32 Idx(int32 X, int32 Y) const { return Y * W + X; }
	bool DansCarte(int32 X, int32 Y) const { return X >= 0 && Y >= 0 && X < W && Y < H; }
	ETuile Tuile(int32 X, int32 Y) const { return DansCarte(X, Y) ? static_cast<ETuile>(Tuiles[Idx(X, Y)]) : ETuile::EauProfonde; }
	EObjet Objet(int32 X, int32 Y) const { return DansCarte(X, Y) ? static_cast<EObjet>(Objets[Idx(X, Y)]) : EObjet::Aucun; }
	bool EstSolide(int32 X, int32 Y) const { return InfoTuile(Tuile(X, Y)).bSolide; }
	double HauteurCase(int32 I) const { return HauteurDepuisAltitude(Altitude[I]); }

	// Hauteur exacte du sol (en cases) à une position en cases (même découpage en triangles que le sol)
	float HauteurEn(float U, float V) const;

	void PoserObjet(int32 X, int32 Y, EObjet O);
	void RetirerObjet(int32 X, int32 Y);

	// Dégage et aplanit un cercle (pour la base), comme World.clearArea
	void Degager(int32 Cx, int32 Cy, int32 Rayon);

private:
	void Generer();
	void PlacerRuines(int32 Max = 30);
	void PlacerRessources();
	void CalculerCoins();
};
